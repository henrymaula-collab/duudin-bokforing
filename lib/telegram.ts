// Pull receipts that Henry sent to the Telegram bot down into the local hög.
//
// The cloud (Supabase, written by the duudin-telegram-relay webhook) only holds a
// REFERENCE per receipt (Telegram file_id). Here, when the app opens, we resolve
// each reference, download the actual image FROM Telegram into data/raw/, and mark
// the row imported — so receipt images only ever live on Telegram (in transit) and
// on this machine (at rest), never in a database we run.
//
// Env (set in .env.local — gitignored; see .env.local.example):
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, TELEGRAM_BOT_TOKEN, TELEGRAM_ALLOWED_CHAT_ID

import { createClient } from "@supabase/supabase-js";
import { saveRawFile, setRawCaption, setRawGroup } from "./inbox";
import { getDb } from "./db";

export interface TelegramSyncResult {
  configured: boolean;
  pulled: number;
  skipped: number;
  errors: { id: number; error: string }[];
}

interface ReceiptRow {
  id: number;
  message_id: number | null;
  file_id: string;
  file_unique_id: string | null;
  file_name: string | null;
  caption: string | null; // the text Henry typed with the photo — owner context for the AI
  sent_at: string | null; // Telegram message date — used to detect albums
}

// ── Album detection ────────────────────────────────────────────────────────
// Photos sent TOGETHER in one Telegram message (an album / media group) document
// ONE purchase — the invoice + the payment confirmation, two crops of a receipt.
// Telegram delivers each album photo as its own message but with (near-)identical
// timestamps and consecutive message ids, and the relay doesn't store the
// media_group_id — so: consecutive rows ≤ 2 s apart = one album. Grouped files
// are booked by processInbox as ONE event with every image attached.

export interface GroupableRow {
  id: number;
  message_id: number | null;
  sent_at: string | null;
}

/** Map row-id → shared group key for every row that belongs to an album (≥ 2 photos). */
export function assignAlbumGroups(rows: GroupableRow[]): Map<number, string> {
  const sorted = [...rows].sort((a, b) => (a.message_id ?? a.id) - (b.message_id ?? b.id));
  const out = new Map<number, string>();
  let group: GroupableRow[] = [];
  const flush = () => {
    if (group.length >= 2) {
      const key = `tg-album-${group[0].message_id ?? group[0].id}`;
      for (const r of group) out.set(r.id, key);
    }
    group = [];
  };
  for (const r of sorted) {
    const t = Date.parse(r.sent_at ?? "");
    const prev = group[group.length - 1];
    const pt = prev ? Date.parse(prev.sent_at ?? "") : NaN;
    if (prev && Number.isFinite(t) && Number.isFinite(pt) && Math.abs(t - pt) <= 2000) {
      group.push(r);
    } else {
      flush();
      group = [r];
    }
  }
  flush();
  return out;
}

function config() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chat = process.env.TELEGRAM_ALLOWED_CHAT_ID;
  return { url, key, token, chat, ok: Boolean(url && key && token) };
}

// Local guard so the same physical image (same Telegram file_unique_id) is never
// pulled into the hög twice, even if it arrives as two separate messages/rows.
function ensureDedupeTable(): void {
  getDb().exec(
    `CREATE TABLE IF NOT EXISTS imported_telegram_files (
       file_unique_id TEXT PRIMARY KEY,
       imported_at    TEXT NOT NULL DEFAULT (datetime('now'))
     );`,
  );
}
function alreadyImported(fuid: string | null): boolean {
  if (!fuid) return false;
  ensureDedupeTable();
  return Boolean(getDb().prepare("SELECT 1 FROM imported_telegram_files WHERE file_unique_id = ?").get(fuid));
}
function markImportedLocal(fuid: string | null): void {
  if (!fuid) return;
  ensureDedupeTable();
  getDb().prepare("INSERT OR IGNORE INTO imported_telegram_files (file_unique_id) VALUES (?)").run(fuid);
}

async function downloadTelegramFile(token: string, fileId: string): Promise<{ buf: Buffer; ext: string }> {
  const meta = await fetch(`https://api.telegram.org/bot${token}/getFile?file_id=${encodeURIComponent(fileId)}`);
  const j = (await meta.json()) as { ok: boolean; description?: string; result?: { file_path?: string } };
  if (!j.ok || !j.result?.file_path) throw new Error(`getFile failed: ${j.description ?? "no file_path"}`);
  const filePath = j.result.file_path;
  const dl = await fetch(`https://api.telegram.org/file/bot${token}/${filePath}`);
  if (!dl.ok) throw new Error(`download failed: HTTP ${dl.status}`);
  const buf = Buffer.from(await dl.arrayBuffer());
  const ext = (filePath.split(".").pop() || "jpg").toLowerCase();
  return { buf, ext };
}

/**
 * Claim all pending receipt rows atomically (so a second app window won't pull the
 * same ones), download each from Telegram into data/raw/, and keep the import mark.
 * On a per-row failure the claim is released so the next open retries it. Returns
 * { configured:false } when the Telegram/Supabase env is not set up yet (no-op).
 */
export async function syncTelegramReceipts(): Promise<TelegramSyncResult> {
  const c = config();
  if (!c.ok) return { configured: false, pulled: 0, skipped: 0, errors: [] };

  const supabase = createClient(c.url!, c.key!, { auth: { persistSession: false } });
  const nowIso = new Date().toISOString();

  // Atomic claim: flip imported_at on every currently-pending row and get them back.
  let claim = supabase.from("telegram_receipts").update({ imported_at: nowIso }).is("imported_at", null);
  if (c.chat) claim = claim.eq("chat_id", Number(c.chat));
  const { data: claimed, error } = await claim.select("id, message_id, file_id, file_unique_id, file_name, caption, sent_at");
  if (error) return { configured: true, pulled: 0, skipped: 0, errors: [{ id: 0, error: error.message }] };

  let pulled = 0;
  let skipped = 0;
  const errors: { id: number; error: string }[] = [];
  const albumGroups = assignAlbumGroups((claimed ?? []) as ReceiptRow[]);

  for (const row of (claimed ?? []) as ReceiptRow[]) {
    try {
      if (alreadyImported(row.file_unique_id)) {
        skipped++;
        continue; // row stays claimed (imported_at set) → won't reappear
      }
      const { buf, ext } = await downloadTelegramFile(c.token!, row.file_id);
      const base = (row.file_name?.replace(/\.[^.]*$/, "") || `tg-${row.message_id ?? row.id}`);
      const savedName = saveRawFile(`${base}.${ext}`, buf);
      // Keep the caption linked to the saved file — processInbox feeds it to the AI.
      if (row.caption) setRawCaption(savedName, row.caption);
      // Album member? Tag it so processInbox books the whole album as ONE event.
      const groupKey = albumGroups.get(row.id);
      if (groupKey) setRawGroup(savedName, groupKey);
      markImportedLocal(row.file_unique_id);
      pulled++;
    } catch (e) {
      // Release the claim so the next app-open retries this receipt.
      await supabase.from("telegram_receipts").update({ imported_at: null }).eq("id", row.id);
      errors.push({ id: row.id, error: (e as Error).message });
    }
  }

  return { configured: true, pulled, skipped, errors };
}
