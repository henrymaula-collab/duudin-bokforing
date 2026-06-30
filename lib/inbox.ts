// The receipt "hög" (inbox): drop receipts deterministically into data/raw/ with
// no AI, then a batch run books the confident ones and queues the uncertain ones
// for review. Reuses the same proposeVoucher engine as the live dropzone.

import fs from "node:fs";
import path from "node:path";
import { getDb, insertVoucher, RAW_DIR, PROCESSED_DIR, RECEIPTS_DIR } from "@/lib/db";
import { analyzeDocument } from "@/lib/anthropic";
import { payInvoice, findOpenInvoiceByReference, findOpenInvoiceByAmount, computeTotals } from "@/lib/invoices";
import type { VoucherProposal, PaymentExtraction } from "@/lib/types";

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

// ── Pending payment review queue (payment confirmations not auto-applied) ──
// A payment screenshot whose reference + amount exactly match an open invoice is
// applied automatically (payInvoice). Anything uncertain — amount mismatch, no
// matching invoice, low confidence — lands here for a one-click confirm.

// "match" is only used for the live "Bokför nu" inline confirm card (exact match,
// shown for a one-click confirm); it is never stored in the pending_payments queue.
// "amount-match" = the reference matched nothing but the amount uniquely matched one
// open invoice, so that invoice is suggested for a one-click confirm (not auto-paid).
export type PaymentReason = "match" | "amount-match" | "amount-mismatch" | "no-match" | "low-confidence";

export interface PendingPayment {
  id: number;
  raw_filename: string;
  receipt_file: string | null;
  reference: string;
  amount: number;
  payer: string | null;
  paid_date: string | null;
  confidence: number;
  matched_invoice_id: number | null;
  reason: PaymentReason;
  notes: string | null;
  created_at: string;
}

function initPayments(): void {
  getDb().exec(`
    CREATE TABLE IF NOT EXISTS pending_payments (
      id                 INTEGER PRIMARY KEY AUTOINCREMENT,
      raw_filename       TEXT NOT NULL,
      receipt_file       TEXT,
      reference          TEXT,
      amount             REAL,
      payer              TEXT,
      paid_date          TEXT,
      confidence         REAL,
      matched_invoice_id INTEGER,
      reason             TEXT NOT NULL,
      notes              TEXT,
      created_at         TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
}

function rowToPendingPayment(r: Record<string, unknown>): PendingPayment {
  return {
    id: r.id as number,
    raw_filename: r.raw_filename as string,
    receipt_file: (r.receipt_file as string) ?? null,
    reference: (r.reference as string) ?? "",
    amount: (r.amount as number) ?? 0,
    payer: (r.payer as string) ?? null,
    paid_date: (r.paid_date as string) ?? null,
    confidence: (r.confidence as number) ?? 0,
    matched_invoice_id: (r.matched_invoice_id as number) ?? null,
    reason: (r.reason as PaymentReason) ?? "no-match",
    notes: (r.notes as string) ?? null,
    created_at: r.created_at as string,
  };
}

export function addPendingPayment(p: {
  raw_filename: string;
  receipt_file: string | null;
  reference: string;
  amount: number;
  payer: string | null;
  paid_date: string | null;
  confidence: number;
  matched_invoice_id: number | null;
  reason: PaymentReason;
  notes: string | null;
}): number {
  initPayments();
  const res = getDb()
    .prepare(
      `INSERT INTO pending_payments
         (raw_filename, receipt_file, reference, amount, payer, paid_date, confidence, matched_invoice_id, reason, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      p.raw_filename,
      p.receipt_file,
      p.reference,
      p.amount,
      p.payer,
      p.paid_date,
      p.confidence,
      p.matched_invoice_id,
      p.reason,
      p.notes,
    );
  return Number(res.lastInsertRowid);
}

export function listPendingPayments(): PendingPayment[] {
  initPayments();
  const rows = getDb().prepare("SELECT * FROM pending_payments ORDER BY id").all() as Array<Record<string, unknown>>;
  return rows.map(rowToPendingPayment);
}

export function getPendingPayment(id: number): PendingPayment | null {
  initPayments();
  const r = getDb().prepare("SELECT * FROM pending_payments WHERE id = ?").get(id) as Record<string, unknown> | undefined;
  return r ? rowToPendingPayment(r) : null;
}

export function deletePendingPayment(id: number): void {
  initPayments();
  getDb().prepare("DELETE FROM pending_payments WHERE id = ?").run(id);
}

// ── Payment de-duplication (one payment can arrive as several screenshots) ──
// A single bank payment is often photographed as TWO screenshots (the top of the
// confirmation and the scrolled-down details). They must collapse to ONE booking.
// We fingerprint every payment we've already handled and skip repeats. The soft
// key (reference + amount) is present on every screenshot of the same payment; the
// archive code (arkistointitunnus), when visible, is a strong secondary key.

function initSeenPayments(): void {
  getDb().exec(`
    CREATE TABLE IF NOT EXISTS seen_payments (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      soft_key     TEXT,
      archive_code TEXT,
      reference    TEXT,
      amount       REAL,
      paid_date    TEXT,
      outcome      TEXT,
      ref_id       INTEGER,
      created_at   TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_seen_payments_soft ON seen_payments(soft_key);
    CREATE INDEX IF NOT EXISTS idx_seen_payments_archive ON seen_payments(archive_code);
  `);
}

const digitsOnly = (s: string | null | undefined) => (s ?? "").replace(/\D/g, "");

// Stable key shared by every screenshot of the same payment: reference + amount.
// (Deliberately excludes paid_date, which one crop may omit; an invoice is paid
// once, so reference+amount collision between two real payments is negligible.)
function paymentSoftKey(p: PaymentExtraction): string {
  return `${digitsOnly(p.reference)}|${Math.round((p.amount ?? 0) * 100)}`;
}
function paymentArchiveKey(p: PaymentExtraction): string {
  return (p.archive_code ?? "").replace(/\s/g, "").toUpperCase();
}

/** True if a payment with the same soft key (or archive code) was already handled. */
export function isDuplicatePayment(p: PaymentExtraction): boolean {
  initSeenPayments();
  const db = getDb();
  const soft = paymentSoftKey(p);
  if (db.prepare("SELECT 1 FROM seen_payments WHERE soft_key = ? LIMIT 1").get(soft)) return true;
  const arch = paymentArchiveKey(p);
  if (arch && db.prepare("SELECT 1 FROM seen_payments WHERE archive_code = ? LIMIT 1").get(arch)) return true;
  return false;
}

/** Record a handled payment so later screenshots of it are recognised as duplicates. */
export function recordSeenPayment(p: PaymentExtraction, outcome: "paid" | "queued", refId: number | null): void {
  initSeenPayments();
  getDb()
    .prepare(
      `INSERT INTO seen_payments (soft_key, archive_code, reference, amount, paid_date, outcome, ref_id)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(paymentSoftKey(p), paymentArchiveKey(p) || null, p.reference, p.amount, p.paid_date ?? null, outcome, refId);
}

// Apply a payment confirmation: auto-pay the matched invoice when reference AND
// amount match exactly (Henry's choice), otherwise queue it for one-click review.
// When the reference matches nothing, fall back to a UNIQUE amount match and
// suggest that invoice (queued, not auto-paid — the reference didn't line up).
function routePayment(
  payment: PaymentExtraction,
  rawName: string,
  receiptFile: string,
): { outcome: "paid" | "queued"; invoiceNumber?: number; reason?: PaymentReason; pendingId?: number } {
  const queue = (matchId: number | null, reason: PaymentReason) => {
    const pendingId = addPendingPayment({
      raw_filename: rawName,
      receipt_file: receiptFile,
      reference: payment.reference,
      amount: payment.amount,
      payer: payment.payer ?? null,
      paid_date: payment.paid_date ?? null,
      confidence: payment.confidence,
      matched_invoice_id: matchId,
      reason,
      notes: payment.notes ?? null,
    });
    return { outcome: "queued" as const, reason, pendingId };
  };

  const match = findOpenInvoiceByReference(payment.reference);
  if (!match) {
    // Reference matched no invoice — try to suggest one by a unique amount match.
    const byAmount = findOpenInvoiceByAmount(payment.amount);
    return byAmount ? queue(byAmount.id, "amount-match") : queue(null, "no-match");
  }

  const gross = Math.round(computeTotals(match.lines).gross * 100) / 100;
  const amountOk = Math.abs(gross - payment.amount) <= 0.01;
  if (amountOk && payment.confidence >= 0.6) {
    payInvoice(match.id, payment.paid_date || undefined);
    return { outcome: "paid", invoiceNumber: match.number };
  }
  return queue(match.id, amountOk ? "low-confidence" : "amount-mismatch");
}

// ── Batch processing ──────────────────────────────────────────────────────

export interface InboxRunSummary {
  processed: number;
  booked: number; // purchase receipts auto-booked
  queued: number; // purchase receipts sent to the review queue
  paid: number; // payment confirmations that auto-marked an invoice paid
  paymentsQueued: number; // payment confirmations sent to the payment review queue
  paymentsDuplicate: number; // payment screenshots skipped as a repeat of one already handled
  threshold: number;
  errors: { file: string; error: string }[];
}

/**
 * Process every item waiting in data/raw/: read each with Claude, which classifies
 * it as a purchase receipt or a payment confirmation.
 *   receipt, confidence >= AUTO_BOOK_CONFIDENCE → book the voucher automatically
 *   receipt, confidence <  AUTO_BOOK_CONFIDENCE → queue it for manual review
 *   payment, reference + amount match an open invoice → mark that invoice paid
 *   payment, otherwise → payment review queue (one-click confirm)
 * Either way the raw file is moved to data/processed/ so it is never handled twice.
 *
 * Shared by the in-app route (POST /api/raw/process) and the on-open auto-run.
 * `onEvent` lets a caller stream per-file progress to a log.
 */
export async function processInbox(onEvent?: (msg: string) => void): Promise<InboxRunSummary> {
  const files = listRawFiles();
  let booked = 0;
  let queued = 0;
  let paid = 0;
  let paymentsQueued = 0;
  let paymentsDuplicate = 0;
  const errors: { file: string; error: string }[] = [];
  onEvent?.(`${files.length} item(s) in the hög.`);

  for (const f of files) {
    try {
      const buf = readRawFile(f.name);
      const analysis = await analyzeDocument(buf.toString("base64"), mediaTypeForExt(f.ext));

      // Preserve the original image so it stays attached to the voucher / payment.
      fs.mkdirSync(RECEIPTS_DIR, { recursive: true });
      const receiptFile = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${f.ext || "bin"}`;
      fs.writeFileSync(path.join(RECEIPTS_DIR, receiptFile), buf);

      if (analysis.kind === "payment") {
        const p = analysis.payment;
        if (isDuplicatePayment(p)) {
          // A second screenshot of a payment we already handled — skip, don't re-book/re-queue.
          paymentsDuplicate++;
          onEvent?.(`⊘ duplicate payment skipped  (ref ${p.reference}, ${p.amount}) — same as one already processed`);
        } else {
          const r = routePayment(p, f.name, receiptFile);
          recordSeenPayment(p, r.outcome, r.outcome === "paid" ? (r.invoiceNumber ?? null) : (r.pendingId ?? null));
          if (r.outcome === "paid") {
            paid++;
            onEvent?.(`€ paid invoice #${r.invoiceNumber}  (ref ${p.reference}, ${p.amount})`);
          } else {
            paymentsQueued++;
            onEvent?.(`• payment queued  (${r.reason}, ref ${p.reference}) → review`);
          }
        }
      } else {
        const proposal = analysis.voucher;
        const confidence = typeof proposal.confidence === "number" ? proposal.confidence : 0;
        if (confidence >= AUTO_BOOK_CONFIDENCE) {
          insertVoucher(proposal, f.name, receiptFile);
          booked++;
          onEvent?.(`✓ booked  ${f.name}  (${proposal.counterparty ?? "?"}, conf ${confidence.toFixed(2)})`);
        } else {
          addPending({ raw_filename: f.name, receipt_file: receiptFile, confidence, proposal });
          queued++;
          onEvent?.(`• queued  ${f.name}  (conf ${confidence.toFixed(2)} < ${AUTO_BOOK_CONFIDENCE}) → review`);
        }
      }
      moveRawToProcessed(f.name);
    } catch (e) {
      const error = (e as Error).message;
      errors.push({ file: f.name, error });
      onEvent?.(`✗ error   ${f.name}: ${error}`);
    }
  }

  return { processed: files.length, booked, queued, paid, paymentsQueued, paymentsDuplicate, threshold: AUTO_BOOK_CONFIDENCE, errors };
}

// ── Weekly auto-run (in-app, triggered when the app is opened) ─────────────
// macOS TCC blocks a background launchd job from reading the project's data/
// under ~/Documents, so instead the batch run is triggered from inside the
// already-authorised app: when Duudin is opened and it has been ≥ 7 days since
// the last run, the hög is booked. Runs at most once per interval; if the hög
// is empty there is no Claude call (zero cost).

export const INBOX_AUTORUN_INTERVAL_DAYS = 7;
const AUTORUN_MARK_KEY = "last_inbox_autorun";

function getAutorunMark(): number | null {
  const r = getDb()
    .prepare("SELECT value FROM settings WHERE key = ?")
    .get(AUTORUN_MARK_KEY) as { value: string } | undefined;
  if (!r?.value) return null;
  const t = Date.parse(r.value);
  return Number.isNaN(t) ? null : t;
}

function setAutorunMark(iso: string): void {
  getDb()
    .prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
    .run(AUTORUN_MARK_KEY, iso);
}

export interface AutorunResult {
  ran: boolean;
  reason?: "not-due" | "empty";
  summary?: InboxRunSummary;
  lastRun: string | null;
}

/**
 * Book the hög if it is due (≥ INBOX_AUTORUN_INTERVAL_DAYS since the last run)
 * and non-empty. Called on app load. The mark is claimed synchronously BEFORE
 * the (awaited) Claude calls, so a second concurrent app-open sees the fresh
 * mark and will not double-run the batch.
 */
export async function maybeAutorunInbox(now: Date = new Date()): Promise<AutorunResult> {
  const mark = getAutorunMark();
  const markIso = mark === null ? null : new Date(mark).toISOString();
  const dueMs = INBOX_AUTORUN_INTERVAL_DAYS * 24 * 60 * 60 * 1000;
  const due = mark === null || now.getTime() - mark >= dueMs;
  if (!due) return { ran: false, reason: "not-due", lastRun: markIso };

  if (listRawFiles().length === 0) return { ran: false, reason: "empty", lastRun: markIso };

  // Claim the slot first (synchronous, before any await) to de-dupe concurrent opens.
  const stamp = now.toISOString();
  setAutorunMark(stamp);
  const summary = await processInbox();
  return { ran: true, summary, lastRun: stamp };
}
