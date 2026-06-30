// Invoice management — types, DB init, and data access.
// Uses its own tables (invoices + invoice_lines) created idempotently via init().
// Import getDb() from "@/lib/db"; never modifies db.ts or lib/types.ts.

import { getDb, getAccounts, getSettings, insertVoucher } from "@/lib/db";
import type { VoucherEntry, VoucherProposal } from "@/lib/types";

// ---------------------------------------------------------------------------
// Types (exported so pages and API routes can use them without touching lib/types.ts)
// ---------------------------------------------------------------------------

export interface InvoiceLine {
  description: string;
  quantity: number;
  unit_price: number;
  vat_rate: number; // e.g. 25.5, 14, 10, 0
}

export interface Invoice {
  id: number;
  number: number;
  date: string;        // ISO date YYYY-MM-DD
  due_date: string;    // ISO date YYYY-MM-DD
  customer_name: string;
  customer_business_id?: string;
  customer_address?: string;
  viitenumero: string;
  status: "draft" | "sent" | "paid";
  notes?: string;
  voucher_id?: number | null; // ledger voucher created when the invoice was booked ("sent")
  payment_voucher_id?: number | null; // settlement voucher created on "paid" (lets delete revert cleanly)
  language: string; // 'fi' | 'sv' | 'en' — language the invoice is rendered in
  customer_id?: number | null; // link to saved customer (for prefilling next time; the invoice keeps its own snapshot)
  subject?: string | null; // invoice subject / otsikko (bold heading above the line table)
  delivery_date?: string | null; // toimituspäivämäärä
  penalty_interest?: number | null; // viivästyskorko %
  complaint_days?: number | null; // huomautusaika (days)
  lines: InvoiceLine[];
  created_at: string;
}

export interface InvoiceTotals {
  net: number;   // sum of qty * unit_price (before VAT)
  vat: number;   // sum of VAT amounts
  gross: number; // net + vat
}

// Per-rate breakdown used on the invoice detail view
export interface VatBreakdown {
  rate: number;
  net: number;
  vat: number;
}

// ---------------------------------------------------------------------------
// DB init (idempotent — call at the top of every exported function)
// ---------------------------------------------------------------------------

function init(): void {
  const db = getDb();
  db.exec(`
    CREATE TABLE IF NOT EXISTS invoices (
      id                   INTEGER PRIMARY KEY AUTOINCREMENT,
      number               INTEGER NOT NULL,
      date                 TEXT NOT NULL,
      due_date             TEXT NOT NULL,
      customer_name        TEXT NOT NULL,
      customer_business_id TEXT,
      customer_address     TEXT,
      viitenumero          TEXT NOT NULL,
      status               TEXT NOT NULL DEFAULT 'draft',
      notes                TEXT,
      voucher_id           INTEGER,
      payment_voucher_id   INTEGER,
      language             TEXT NOT NULL DEFAULT 'fi',
      customer_id          INTEGER,
      subject              TEXT,
      delivery_date        TEXT,
      penalty_interest     REAL,
      complaint_days       INTEGER,
      created_at           TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS invoice_lines (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      invoice_id  INTEGER NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
      description TEXT NOT NULL,
      quantity    REAL NOT NULL,
      unit_price  REAL NOT NULL,
      vat_rate    REAL NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_invoice_lines_invoice ON invoice_lines(invoice_id);
  `);

  // Idempotent migrations for DBs created by an earlier version.
  const cols = (db.prepare("PRAGMA table_info(invoices)").all() as Array<{ name: string }>).map((c) => c.name);
  const addColumn = (name: string, ddl: string) => {
    if (!cols.includes(name)) db.exec(`ALTER TABLE invoices ADD COLUMN ${ddl}`);
  };
  addColumn("voucher_id", "voucher_id INTEGER");
  addColumn("payment_voucher_id", "payment_voucher_id INTEGER");
  addColumn("language", "language TEXT NOT NULL DEFAULT 'fi'");
  addColumn("customer_id", "customer_id INTEGER");
  addColumn("subject", "subject TEXT");
  addColumn("delivery_date", "delivery_date TEXT");
  addColumn("penalty_interest", "penalty_interest REAL");
  addColumn("complaint_days", "complaint_days INTEGER");
}

// ---------------------------------------------------------------------------
// Finnish reference number (viitenumero) — 7-3-1 checksum
// ---------------------------------------------------------------------------

/**
 * Compute a Finnish viitenumero from a base number (invoice number or similar).
 * Algorithm:
 *   1. Take the decimal digits of base.
 *   2. Weight digits from right with repeating pattern 7, 3, 1, 7, 3, 1, …
 *   3. Sum the weighted digits.
 *   4. Check digit = (10 - sum % 10) % 10
 *   5. Append check digit to base digits.
 * Returns the reference as a plain string of digits (no spaces).
 */
export function viitenumero(base: number | string): string {
  const digits = String(base).replace(/\D/g, "");
  const weights = [7, 3, 1];
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    const weight = weights[(digits.length - 1 - i) % 3];
    sum += parseInt(digits[i], 10) * weight;
  }
  const check = (10 - (sum % 10)) % 10;
  return digits + String(check);
}

// ---------------------------------------------------------------------------
// Totals computation (pure — no DB access, also used client-side via copy)
// ---------------------------------------------------------------------------

export function computeTotals(lines: InvoiceLine[]): InvoiceTotals {
  let net = 0;
  let vat = 0;
  for (const line of lines) {
    const lineNet = line.quantity * line.unit_price;
    const lineVat = lineNet * (line.vat_rate / 100);
    net += lineNet;
    vat += lineVat;
  }
  return { net, vat, gross: net + vat };
}

export function computeVatBreakdown(lines: InvoiceLine[]): VatBreakdown[] {
  const byRate: Map<number, { net: number; vat: number }> = new Map();
  for (const line of lines) {
    const lineNet = line.quantity * line.unit_price;
    const lineVat = lineNet * (line.vat_rate / 100);
    const prev = byRate.get(line.vat_rate) ?? { net: 0, vat: 0 };
    byRate.set(line.vat_rate, { net: prev.net + lineNet, vat: prev.vat + lineVat });
  }
  return Array.from(byRate.entries())
    .sort(([a], [b]) => b - a)
    .map(([rate, { net, vat }]) => ({ rate, net, vat }));
}

// ---------------------------------------------------------------------------
// Auto-increment invoice number
// ---------------------------------------------------------------------------

export function nextInvoiceNumber(): number {
  init();
  const db = getDb();
  const row = db.prepare("SELECT MAX(number) AS n FROM invoices").get() as { n: number | null };
  const fromInvoices = row.n ?? 1000;
  // High-water mark in settings so a deleted invoice's number is NEVER reused
  // (a sequential invoice number must stay unique even after deletions).
  const hw = db.prepare("SELECT value FROM settings WHERE key = 'last_invoice_number'").get() as
    | { value: string }
    | undefined;
  const fromSetting = hw ? Number(hw.value) || 1000 : 1000;
  return Math.max(fromInvoices, fromSetting) + 1;
}

// ---------------------------------------------------------------------------
// CRUD
// ---------------------------------------------------------------------------

function rowToLines(invoiceId: number): InvoiceLine[] {
  const db = getDb();
  const rows = db
    .prepare("SELECT description, quantity, unit_price, vat_rate FROM invoice_lines WHERE invoice_id = ? ORDER BY id")
    .all(invoiceId) as Array<{ description: string; quantity: number; unit_price: number; vat_rate: number }>;
  return rows.map((r) => ({
    description: r.description,
    quantity: r.quantity,
    unit_price: r.unit_price,
    vat_rate: r.vat_rate,
  }));
}

function rowToInvoice(r: Record<string, unknown>): Invoice {
  return {
    id: r.id as number,
    number: r.number as number,
    date: r.date as string,
    due_date: r.due_date as string,
    customer_name: r.customer_name as string,
    customer_business_id: (r.customer_business_id as string) ?? undefined,
    customer_address: (r.customer_address as string) ?? undefined,
    viitenumero: r.viitenumero as string,
    status: (r.status as Invoice["status"]) ?? "draft",
    notes: (r.notes as string) ?? undefined,
    voucher_id: (r.voucher_id as number) ?? null,
    payment_voucher_id: (r.payment_voucher_id as number) ?? null,
    language: (r.language as string) ?? "fi",
    customer_id: (r.customer_id as number) ?? null,
    subject: (r.subject as string) ?? null,
    delivery_date: (r.delivery_date as string) ?? null,
    penalty_interest: (r.penalty_interest as number) ?? null,
    complaint_days: (r.complaint_days as number) ?? null,
    lines: rowToLines(r.id as number),
    created_at: r.created_at as string,
  };
}

export function listInvoices(): Invoice[] {
  init();
  const db = getDb();
  const rows = db.prepare("SELECT * FROM invoices ORDER BY number DESC").all() as Array<Record<string, unknown>>;
  return rows.map(rowToInvoice);
}

export function getInvoice(id: number): Invoice | null {
  init();
  const db = getDb();
  const row = db.prepare("SELECT * FROM invoices WHERE id = ?").get(id) as Record<string, unknown> | undefined;
  if (!row) return null;
  return rowToInvoice(row);
}

/** Reference numbers compared as digits only (banks may group them in 5s). */
function normalizeReference(s: string): string {
  return (s || "").replace(/\D/g, "");
}

/** Invoices that are booked + awaiting payment (status 'sent'). */
export function listOpenInvoices(): Invoice[] {
  return listInvoices().filter((i) => i.status === "sent");
}

/** Find an open (sent, unpaid) invoice whose viitenumero matches a payment reference. */
export function findOpenInvoiceByReference(reference: string): Invoice | null {
  const target = normalizeReference(reference);
  if (!target) return null;
  return listOpenInvoices().find((i) => normalizeReference(i.viitenumero) === target) ?? null;
}

/**
 * Fallback for when a payment's reference doesn't match any invoice (e.g. the
 * customer paid against an invoice number from a different system): find an open
 * invoice whose gross equals the paid amount. Returns it ONLY when exactly one
 * open invoice matches the amount — an ambiguous amount returns null so the
 * payment stays in the review queue rather than being misapplied.
 */
export function findOpenInvoiceByAmount(amount: number, tolerance = 0.01): Invoice | null {
  const hits = listOpenInvoices().filter(
    (i) => Math.abs(round2(computeTotals(i.lines).gross) - amount) <= tolerance,
  );
  return hits.length === 1 ? hits[0] : null;
}

export interface CreateInvoicePayload {
  date: string;
  due_date: string;
  customer_name: string;
  customer_business_id?: string;
  customer_address?: string; // composed single/multi-line snapshot shown on the invoice
  notes?: string;
  language?: string; // 'fi' | 'sv' | 'en' — defaults to 'fi'
  customer_id?: number | null; // saved-customer link, if picked
  subject?: string | null;
  delivery_date?: string | null;
  penalty_interest?: number | null;
  complaint_days?: number | null;
  lines: InvoiceLine[];
  // Structured customer fields ("Asiakkaan tiedot") — not stored on the invoice
  // itself; forwarded by the API route to upsertCustomer so the saved customer
  // record keeps them. The invoice only snapshots `customer_address` (composed).
  customer_street_address?: string | null;
  customer_postal_code?: string | null;
  customer_city?: string | null;
  customer_country?: string | null;
  customer_phone?: string | null;
  customer_email?: string | null;
  customer_billing_method?: string | null;
  customer_payment_term_days?: number | null;
}

export function createInvoice(payload: CreateInvoicePayload): { id: number; number: number; viitenumero: string } {
  init();
  const db = getDb();

  const number = nextInvoiceNumber();
  const ref = viitenumero(number);

  db.prepare("BEGIN").run();
  try {
    const res = db
      .prepare(
        `INSERT INTO invoices
           (number, date, due_date, customer_name, customer_business_id, customer_address,
            viitenumero, status, notes, language, customer_id, subject, delivery_date, penalty_interest, complaint_days)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        number,
        payload.date,
        payload.due_date,
        payload.customer_name,
        payload.customer_business_id ?? null,
        payload.customer_address ?? null,
        ref,
        payload.notes ?? null,
        payload.language ?? "fi",
        payload.customer_id ?? null,
        payload.subject ?? null,
        payload.delivery_date ?? null,
        payload.penalty_interest ?? null,
        payload.complaint_days ?? null,
      );
    const id = Number(res.lastInsertRowid);
    const lineStmt = db.prepare(
      "INSERT INTO invoice_lines (invoice_id, description, quantity, unit_price, vat_rate) VALUES (?, ?, ?, ?, ?)",
    );
    for (const line of payload.lines) {
      lineStmt.run(id, line.description, line.quantity, line.unit_price, line.vat_rate);
    }
    // Advance the persistent high-water mark so this number is never reused.
    db.prepare(
      "INSERT INTO settings (key, value) VALUES ('last_invoice_number', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    ).run(String(number));
    db.prepare("COMMIT").run();
    return { id, number, viitenumero: ref };
  } catch (err) {
    db.prepare("ROLLBACK").run();
    throw err;
  }
}

/**
 * Update a DRAFT invoice in place (fields + lines replaced). The invoice number
 * and viitenumero stay fixed. Refuses anything already booked — a booked invoice
 * must be reverted (delete its voucher) before it can be edited again.
 */
export function updateInvoice(id: number, payload: CreateInvoicePayload): void {
  init();
  const db = getDb();
  const existing = getInvoice(id);
  if (!existing) throw new Error("Fakturan hittades inte.");
  if (existing.status !== "draft" || existing.voucher_id) {
    throw new Error("Endast utkast kan redigeras. Återställ (radera verifikatet) först.");
  }

  db.prepare("BEGIN").run();
  try {
    db.prepare(
      `UPDATE invoices SET
         date = ?, due_date = ?, customer_name = ?, customer_business_id = ?, customer_address = ?,
         notes = ?, language = ?, customer_id = ?, subject = ?, delivery_date = ?,
         penalty_interest = ?, complaint_days = ?
       WHERE id = ?`,
    ).run(
      payload.date,
      payload.due_date,
      payload.customer_name,
      payload.customer_business_id ?? null,
      payload.customer_address ?? null,
      payload.notes ?? null,
      payload.language ?? "fi",
      payload.customer_id ?? null,
      payload.subject ?? null,
      payload.delivery_date ?? null,
      payload.penalty_interest ?? null,
      payload.complaint_days ?? null,
      id,
    );
    db.prepare("DELETE FROM invoice_lines WHERE invoice_id = ?").run(id);
    const lineStmt = db.prepare(
      "INSERT INTO invoice_lines (invoice_id, description, quantity, unit_price, vat_rate) VALUES (?, ?, ?, ?, ?)",
    );
    for (const line of payload.lines) {
      lineStmt.run(id, line.description, line.quantity, line.unit_price, line.vat_rate);
    }
    db.prepare("COMMIT").run();
  } catch (err) {
    db.prepare("ROLLBACK").run();
    throw err;
  }
}

// ---------------------------------------------------------------------------
// Ledger integration — book an invoice into the double-entry ledger
// ---------------------------------------------------------------------------
//
// "Book on send": turning a draft into a sent invoice posts a sales voucher so
// the revenue and output VAT flow automatically into Rapporter and Moms.
//
//   D 1701 Myyntisaamiset       gross (customer receivable)
//   K 3000 Myynti               net, per VAT rate (0 % lines -> 3010 Myynti 2)
//   K 2939 Arvonlisäverovelka   output VAT (aggregate)
//
// Marking the invoice paid posts the settlement:
//   D 1910 Pankkitili 1         gross
//   K 1701 Myyntisaamiset       gross

const ACCT_RECEIVABLE = 1701; // Myyntisaamiset
const ACCT_VAT_LIABILITY = 2939; // Arvonlisäverovelka (utgående moms)
const ACCT_ZERO_RATE_SALES = 3010; // Myynti 2 (momsfri / EU-tjänst)

const round2 = (n: number) => Math.round(n * 100) / 100;

function accountNameMap(): Map<number, string> {
  return new Map(getAccounts().map((a) => [a.number, a.name]));
}

/**
 * Book a draft invoice into the ledger and move it to status `sent`.
 * Idempotent guard: throws if the invoice is missing, already booked
 * (has a voucher_id), or no longer a draft. Reuses insertVoucher().
 */
export function bookInvoice(id: number): { voucherId: number; number: number } {
  init();
  const db = getDb();
  const invoice = getInvoice(id);
  if (!invoice) throw new Error("Fakturan hittades inte.");
  if (invoice.voucher_id || invoice.status !== "draft") {
    throw new Error("Fakturan är redan bokförd.");
  }

  const names = accountNameMap();
  const settings = getSettings();
  const salesAccount = Number(settings.default_sales_account || "3000") || 3000;
  const breakdown = computeVatBreakdown(invoice.lines); // per rate, sorted desc, includes 0 %

  const creditRows: VoucherEntry[] = [];
  let totalNet = 0;
  let totalVat = 0;
  for (const vb of breakdown) {
    const net = round2(vb.net);
    if (Math.abs(net) < 0.005) continue;
    const vat = round2(vb.vat);
    totalNet = round2(totalNet + net);
    totalVat = round2(totalVat + vat);
    const acct = vb.rate > 0 ? salesAccount : ACCT_ZERO_RATE_SALES;
    creditRows.push({
      account: acct,
      account_name: names.get(acct) ?? "Myynti",
      debit: 0,
      credit: net,
      vat_rate: vb.rate, // carried so /moms can derive the per-rate breakdown
    });
  }
  const gross = round2(totalNet + totalVat);

  const entries: VoucherEntry[] = [
    {
      account: ACCT_RECEIVABLE,
      account_name: names.get(ACCT_RECEIVABLE) ?? "Myyntisaamiset",
      debit: gross,
      credit: 0,
      vat_rate: null,
    },
    ...creditRows,
  ];
  if (totalVat >= 0.005) {
    entries.push({
      account: ACCT_VAT_LIABILITY,
      account_name: names.get(ACCT_VAT_LIABILITY) ?? "Arvonlisäverovelka",
      debit: 0,
      credit: totalVat,
      vat_rate: null,
    });
  }

  const proposal: VoucherProposal = {
    date: invoice.date,
    counterparty: invoice.customer_name,
    counterparty_vat: invoice.customer_business_id ?? null,
    description: `Myyntilasku #${invoice.number}${invoice.customer_name ? ` — ${invoice.customer_name}` : ""}`,
    total_gross: gross,
    payment_method: "unknown", // sales invoice booked to receivables — no payment yet
    confidence: 1,
    notes: `Bokförd från faktura #${invoice.number}. Viitenumero ${invoice.viitenumero}, förfaller ${invoice.due_date}.`,
    entries,
  };

  const voucherId = insertVoucher(proposal);
  db.prepare("UPDATE invoices SET status = 'sent', voucher_id = ? WHERE id = ?").run(voucherId, id);
  return { voucherId, number: invoice.number };
}

/**
 * Mark a booked (sent) invoice as paid and post the settlement voucher
 * (D bank / K receivable). Throws if the invoice is still a draft (book it
 * first) or already paid. `paidDate` defaults to the due date.
 */
export function payInvoice(id: number, paidDate?: string): { voucherId: number; number: number } {
  init();
  const db = getDb();
  const invoice = getInvoice(id);
  if (!invoice) throw new Error("Fakturan hittades inte.");
  if (invoice.status === "draft" || !invoice.voucher_id) {
    throw new Error("Bokför fakturan först (Bokför & skicka).");
  }
  if (invoice.status === "paid") throw new Error("Fakturan är redan markerad som betald.");

  const names = accountNameMap();
  const settings = getSettings();
  const bankAccount = Number(settings.default_bank_account || "1910") || 1910;
  const gross = round2(computeTotals(invoice.lines).gross);

  const proposal: VoucherProposal = {
    date: paidDate || invoice.due_date || invoice.date,
    counterparty: invoice.customer_name,
    counterparty_vat: invoice.customer_business_id ?? null,
    description: `Maksu: Myyntilasku #${invoice.number}${invoice.customer_name ? ` — ${invoice.customer_name}` : ""}`,
    total_gross: gross,
    payment_method: "bank",
    confidence: 1,
    notes: `Betalning av faktura #${invoice.number} (viitenumero ${invoice.viitenumero}).`,
    entries: [
      {
        account: bankAccount,
        account_name: names.get(bankAccount) ?? "Pankkitili 1",
        debit: gross,
        credit: 0,
        vat_rate: null,
      },
      {
        account: ACCT_RECEIVABLE,
        account_name: names.get(ACCT_RECEIVABLE) ?? "Myyntisaamiset",
        debit: 0,
        credit: gross,
        vat_rate: null,
      },
    ],
  };

  const voucherId = insertVoucher(proposal);
  // Link the settlement voucher so deleting the invoice (or that voucher) reverts cleanly.
  db.prepare("UPDATE invoices SET status = 'paid', payment_voucher_id = ? WHERE id = ?").run(voucherId, id);
  return { voucherId, number: invoice.number };
}

/**
 * Delete an invoice and everything it created: its line items (cascade) and any
 * ledger vouchers it posted (sale + payment) so a mistaken invoice leaves no
 * orphaned bookkeeping behind. Safe no-op if the invoice doesn't exist.
 */
export function deleteInvoice(id: number): { number: number | null } {
  init();
  const db = getDb();
  const invoice = getInvoice(id);
  if (!invoice) return { number: null };

  db.prepare("BEGIN").run();
  try {
    // Remove the ledger vouchers this invoice created (entries cascade via FK).
    const voucherIds = [invoice.voucher_id, invoice.payment_voucher_id].filter(
      (v): v is number => typeof v === "number" && v > 0,
    );
    const delVoucher = db.prepare("DELETE FROM vouchers WHERE id = ?");
    for (const vid of voucherIds) delVoucher.run(vid);
    // Delete the invoice (invoice_lines cascade via FK).
    db.prepare("DELETE FROM invoices WHERE id = ?").run(id);
    db.prepare("COMMIT").run();
    return { number: invoice.number };
  } catch (err) {
    db.prepare("ROLLBACK").run();
    throw err;
  }
}
