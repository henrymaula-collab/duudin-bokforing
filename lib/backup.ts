// Cloud backup of the local financial data (which the git repo deliberately
// never contains): all receipt images plus a consistent SQLite snapshot go to
// a private Supabase Storage bucket, and the DB snapshot is also mirrored to
// ~/DuudinBackup/ so Time Machine / iCloud can carry a second local copy.
//
// Env (the same pair lib/telegram.ts already uses — see .env.local.example):
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
// Leave them unset to disable — every entry point no-ops with {configured:false}.

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { getDb, RECEIPTS_DIR, PROCESSED_DIR } from "@/lib/db";

const BUCKET = "duudin-backup";

// Run at most once per day (throttled via the last_backup_run settings mark).
export const BACKUP_INTERVAL_DAYS = 1;
const BACKUP_MARK_KEY = "last_backup_run";

export interface BackupRunSummary {
  configured: boolean;
  uploadedImages: number; // images newly uploaded this run
  skippedImages: number; // images already present in the bucket
  dbUploaded: boolean; // db/duudin-latest.db refreshed
  weeklySnapshot: boolean; // a dated db/duudin-YYYY-MM-DD.db was added this run
  dbSnapshotCount: number; // dated weekly snapshots now kept in the bucket
  localMirror: string | null; // path of the local DB mirror written this run
  errors: string[];
}

function config() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return { url, key, ok: Boolean(url && key) };
}

// ── Small local helpers ────────────────────────────────────────────────────

function contentTypeFor(name: string): string {
  switch ((name.split(".").pop() || "").toLowerCase()) {
    case "png":
      return "image/png";
    case "webp":
      return "image/webp";
    case "gif":
      return "image/gif";
    case "pdf":
      return "application/pdf";
    case "jpg":
    case "jpeg":
      return "image/jpeg";
    default:
      return "application/octet-stream";
  }
}

function listLocalFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((n) => !n.startsWith(".") && fs.statSync(path.join(dir, n)).isFile());
}

/** Every object name under a bucket folder (paginated — list() caps at 1000). */
async function listBucketNames(supabase: SupabaseClient, folder: string): Promise<Set<string>> {
  const names = new Set<string>();
  const limit = 1000;
  for (let offset = 0; ; offset += limit) {
    const { data, error } = await supabase.storage.from(BUCKET).list(folder, { limit, offset });
    if (error) throw new Error(`list ${folder}/ failed: ${error.message}`);
    for (const o of data ?? []) names.add(o.name);
    if (!data || data.length < limit) break;
  }
  return names;
}

async function ensureBucket(supabase: SupabaseClient): Promise<void> {
  // Create the private bucket on the first run. "Already exists" is the normal
  // case afterwards; any real problem surfaces on the first upload instead.
  await supabase.storage.createBucket(BUCKET, { public: false }).catch(() => undefined);
}

// ISO-8601 week key (e.g. "2026-W27") — used to keep ONE dated DB snapshot per week.
function isoWeekKey(d: Date): string {
  const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = date.getUTCDay() || 7; // Mon=1 … Sun=7
  date.setUTCDate(date.getUTCDate() + 4 - day); // the nearest Thursday decides the week-year
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((date.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${date.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

/**
 * Take a consistent snapshot of the live SQLite DB into a temp file.
 * VACUUM INTO writes a compacted, transaction-consistent copy even while the
 * app has the DB open (safe with WAL) — never copy the live .db file directly.
 */
function snapshotDatabase(): string {
  const tmp = path.join(os.tmpdir(), `duudin-snapshot-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.db`);
  getDb().exec(`VACUUM INTO '${tmp.replace(/'/g, "''")}'`);
  return tmp;
}

// ── The backup run ─────────────────────────────────────────────────────────

/**
 * Full backup pass:
 *  (a) upload every image in data/receipts/ and data/processed/ that the bucket
 *      doesn't have yet (names are timestamp-random and immutable, so presence
 *      by name is a sufficient incremental check; data/raw is transient — skipped),
 *  (b) refresh db/duudin-latest.db from a fresh VACUUM INTO snapshot, plus one
 *      dated db/duudin-YYYY-MM-DD.db per calendar week as history,
 *  (c) mirror the DB snapshot to ~/DuudinBackup/duudin-latest.db locally.
 * Per-file failures are collected in errors[] — one bad file never aborts the run.
 */
export async function runBackup(now: Date = new Date()): Promise<BackupRunSummary> {
  const summary: BackupRunSummary = {
    configured: false,
    uploadedImages: 0,
    skippedImages: 0,
    dbUploaded: false,
    weeklySnapshot: false,
    dbSnapshotCount: 0,
    localMirror: null,
    errors: [],
  };
  const c = config();
  if (!c.ok) return summary;
  summary.configured = true;

  const supabase = createClient(c.url!, c.key!, { auth: { persistSession: false } });
  await ensureBucket(supabase);

  // (a) Images — incremental by name.
  const folders = [
    { dir: RECEIPTS_DIR, prefix: "receipts" },
    { dir: PROCESSED_DIR, prefix: "processed" },
  ];
  for (const { dir, prefix } of folders) {
    let existing: Set<string>;
    try {
      existing = await listBucketNames(supabase, prefix);
    } catch (e) {
      summary.errors.push((e as Error).message);
      continue;
    }
    for (const name of listLocalFiles(dir)) {
      if (existing.has(name)) {
        summary.skippedImages++;
        continue;
      }
      try {
        const buf = fs.readFileSync(path.join(dir, name));
        const { error } = await supabase.storage
          .from(BUCKET)
          .upload(`${prefix}/${name}`, buf, { contentType: contentTypeFor(name), upsert: false });
        if (error) throw new Error(error.message);
        summary.uploadedImages++;
      } catch (e) {
        summary.errors.push(`${prefix}/${name}: ${(e as Error).message}`);
      }
    }
  }

  // (b) + (c) Database snapshot → bucket (latest + weekly dated) + local mirror.
  let tmp: string | null = null;
  try {
    tmp = snapshotDatabase();
    const buf = fs.readFileSync(tmp);

    const { error: upErr } = await supabase.storage
      .from(BUCKET)
      .upload("db/duudin-latest.db", buf, { contentType: "application/octet-stream", upsert: true });
    if (upErr) summary.errors.push(`db/duudin-latest.db: ${upErr.message}`);
    else summary.dbUploaded = true;

    // Weekly history: keep one dated snapshot per ISO week (no pruning yet —
    // the count is reported so growth stays visible on the free tier).
    try {
      const dbNames = await listBucketNames(supabase, "db");
      const dated = [...dbNames].filter((n) => /^duudin-\d{4}-\d{2}-\d{2}\.db$/.test(n));
      const thisWeek = isoWeekKey(now);
      const haveThisWeek = dated.some((n) => {
        const m = n.match(/^duudin-(\d{4}-\d{2}-\d{2})\.db$/);
        return m ? isoWeekKey(new Date(m[1])) === thisWeek : false;
      });
      if (!haveThisWeek) {
        const datedName = `duudin-${now.toISOString().slice(0, 10)}.db`;
        const { error } = await supabase.storage
          .from(BUCKET)
          .upload(`db/${datedName}`, buf, { contentType: "application/octet-stream", upsert: true });
        if (error) summary.errors.push(`db/${datedName}: ${error.message}`);
        else {
          summary.weeklySnapshot = true;
          dated.push(datedName);
        }
      }
      summary.dbSnapshotCount = dated.length;
    } catch (e) {
      summary.errors.push(`weekly snapshot: ${(e as Error).message}`);
    }

    // Local mirror OUTSIDE the repo (images already exist locally — DB only).
    try {
      const mirrorDir = path.join(os.homedir(), "DuudinBackup");
      fs.mkdirSync(mirrorDir, { recursive: true });
      const mirror = path.join(mirrorDir, "duudin-latest.db");
      fs.copyFileSync(tmp, mirror);
      summary.localMirror = mirror;
    } catch (e) {
      summary.errors.push(`local mirror: ${(e as Error).message}`);
    }
  } catch (e) {
    summary.errors.push(`db snapshot: ${(e as Error).message}`);
  } finally {
    if (tmp) {
      try {
        fs.unlinkSync(tmp);
      } catch {
        /* tmp cleanup is best-effort */
      }
    }
  }

  return summary;
}

// ── Daily throttle (same claim pattern as maybeAutorunInbox in lib/inbox.ts) ──

function getBackupMark(): number | null {
  const r = getDb()
    .prepare("SELECT value FROM settings WHERE key = ?")
    .get(BACKUP_MARK_KEY) as { value: string } | undefined;
  if (!r?.value) return null;
  const t = Date.parse(r.value);
  return Number.isNaN(t) ? null : t;
}

function setBackupMark(iso: string): void {
  getDb()
    .prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
    .run(BACKUP_MARK_KEY, iso);
}

export interface BackupAutorunResult {
  ran: boolean;
  reason?: "not-due" | "not-configured";
  summary?: BackupRunSummary;
  lastRun: string | null;
}

/**
 * Back up if due (≥ BACKUP_INTERVAL_DAYS since the last run). Called on app
 * load. The mark is claimed synchronously BEFORE the (awaited) uploads, so a
 * second concurrent app-open sees the fresh mark and will not double-run.
 * When the Supabase env is missing the mark is left untouched (stays due →
 * the first run after configuring fires immediately).
 */
export async function maybeRunBackup(now: Date = new Date()): Promise<BackupAutorunResult> {
  const mark = getBackupMark();
  const markIso = mark === null ? null : new Date(mark).toISOString();
  const dueMs = BACKUP_INTERVAL_DAYS * 24 * 60 * 60 * 1000;
  const due = mark === null || now.getTime() - mark >= dueMs;
  if (!due) return { ran: false, reason: "not-due", lastRun: markIso };

  if (!config().ok) return { ran: false, reason: "not-configured", lastRun: markIso };

  // Claim the slot first (synchronous, before any await) to de-dupe concurrent opens.
  const stamp = now.toISOString();
  setBackupMark(stamp);
  const summary = await runBackup(now);
  return { ran: true, summary, lastRun: stamp };
}

/** Run right now regardless of the throttle (the "Säkerhetskopiera nu" button). */
export async function forceBackup(now: Date = new Date()): Promise<BackupAutorunResult> {
  const mark = getBackupMark();
  const markIso = mark === null ? null : new Date(mark).toISOString();
  if (!config().ok) return { ran: false, reason: "not-configured", lastRun: markIso };

  const stamp = now.toISOString();
  setBackupMark(stamp); // a forced run also counts for the daily throttle
  const summary = await runBackup(now);
  return { ran: true, summary, lastRun: stamp };
}

// ── Cheap status (no network) ──────────────────────────────────────────────

export interface BackupStatus {
  configured: boolean;
  lastRun: string | null;
  localImages: { receipts: number; processed: number };
}

export function getBackupStatus(): BackupStatus {
  const mark = getBackupMark();
  return {
    configured: config().ok,
    lastRun: mark === null ? null : new Date(mark).toISOString(),
    localImages: {
      receipts: listLocalFiles(RECEIPTS_DIR).length,
      processed: listLocalFiles(PROCESSED_DIR).length,
    },
  };
}
