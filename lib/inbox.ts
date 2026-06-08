// The receipt "hög" (inbox): drop receipts deterministically into data/raw/ with
// no AI, then a batch run books the confident ones and queues the uncertain ones
// for review. Reuses the same proposeVoucher engine as the live dropzone.

import fs from "node:fs";
import path from "node:path";
import { getDb, RAW_DIR, PROCESSED_DIR } from "@/lib/db";
import type { VoucherProposal } from "@/lib/types";

// Receipts at/above this confidence are booked automatically; below it they go to
// the review queue for manual approval.
export const AUTO_BOOK_CONFIDENCE = 0.8;

// ── Raw file helpers ──────────────────────────────────────────────────────

export interface RawFile {
  name: string;
  size: number;
  mtime: string;
  ext: string;
}

function extOf(name: string): string {
  const e = name.includes(".") ? name.split(".").pop()! : "";
  return e.toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function mediaTypeForExt(ext: string): string {
  switch ((ext || "").toLowerCase()) {
    case "png":
      return "image/png";
    case "webp":
      return "image/webp";
    case "gif":
      return "image/gif";
    case "pdf":
      return "application/pdf";
    default:
      return "image/jpeg";
  }
}

/** Save a dropped file into data/raw/ — no AI, instant. Returns the stored name. */
export function saveRawFile(originalName: string, buf: Buffer): string {
  fs.mkdirSync(RAW_DIR, { recursive: true });
  const ext = extOf(originalName) || "bin";
  const base = (originalName.replace(/\.[^.]*$/, "") || "kvitto").replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 40);
  const name = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}-${base}.${ext}`;
  fs.writeFileSync(path.join(RAW_DIR, name), buf);
  return name;
}

export function listRawFiles(): RawFile[] {
  if (!fs.existsSync(RAW_DIR)) return [];
  return fs
    .readdirSync(RAW_DIR)
    .filter((n) => !n.startsWith("."))
    .map((n) => {
      const st = fs.statSync(path.join(RAW_DIR, n));
      return { name: n, size: st.size, mtime: st.mtime.toISOString(), ext: extOf(n) };
    })
    .sort((a, b) => a.mtime.localeCompare(b.mtime));
}

export function readRawFile(name: string): Buffer {
  return fs.readFileSync(path.join(RAW_DIR, path.basename(name)));
}

export function removeRawFile(name: string): void {
  const p = path.join(RAW_DIR, path.basename(name));
  if (fs.existsSync(p)) fs.unlinkSync(p);
}

/** Move a processed raw file out of the inbox so it isn't booked twice. */
export function moveRawToProcessed(name: string): void {
  fs.mkdirSync(PROCESSED_DIR, { recursive: true });
  const safe = path.basename(name);
  const from = path.join(RAW_DIR, safe);
  if (fs.existsSync(from)) fs.renameSync(from, path.join(PROCESSED_DIR, safe));
}

// ── Pending review queue (low-confidence proposals) ───────────────────────

export interface PendingVoucher {
  id: number;
  raw_filename: string;
  receipt_file: string | null;
  confidence: number;
  proposal: VoucherProposal;
  created_at: string;
}

function init(): void {
  getDb().exec(`
    CREATE TABLE IF NOT EXISTS pending_vouchers (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      raw_filename TEXT NOT NULL,
      receipt_file TEXT,
      confidence   REAL,
      proposal     TEXT NOT NULL,
      created_at   TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
}

function rowToPending(r: Record<string, unknown>): PendingVoucher {
  return {
    id: r.id as number,
    raw_filename: r.raw_filename as string,
    receipt_file: (r.receipt_file as string) ?? null,
    confidence: (r.confidence as number) ?? 0,
    proposal: JSON.parse(r.proposal as string) as VoucherProposal,
    created_at: r.created_at as string,
  };
}

export function addPending(p: {
  raw_filename: string;
  receipt_file: string | null;
  confidence: number;
  proposal: VoucherProposal;
}): number {
  init();
  const res = getDb()
    .prepare("INSERT INTO pending_vouchers (raw_filename, receipt_file, confidence, proposal) VALUES (?, ?, ?, ?)")
    .run(p.raw_filename, p.receipt_file, p.confidence, JSON.stringify(p.proposal));
  return Number(res.lastInsertRowid);
}

export function listPending(): PendingVoucher[] {
  init();
  const rows = getDb().prepare("SELECT * FROM pending_vouchers ORDER BY id").all() as Array<Record<string, unknown>>;
  return rows.map(rowToPending);
}

export function getPending(id: number): PendingVoucher | null {
  init();
  const r = getDb().prepare("SELECT * FROM pending_vouchers WHERE id = ?").get(id) as Record<string, unknown> | undefined;
  return r ? rowToPending(r) : null;
}

export function deletePending(id: number): void {
  init();
  getDb().prepare("DELETE FROM pending_vouchers WHERE id = ?").run(id);
}
