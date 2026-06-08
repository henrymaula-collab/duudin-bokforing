// Invoice management — types, DB init, and data access.
// Uses its own tables (invoices + invoice_lines) created idempotently via init().
// Import getDb() from "@/lib/db"; never modifies db.ts or lib/types.ts.

import { getDb } from "@/lib/db";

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
  return (row.n ?? 1000) + 1;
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

export interface CreateInvoicePayload {
  date: string;
  due_date: string;
  customer_name: string;
  customer_business_id?: string;
  customer_address?: string;
  notes?: string;
  lines: InvoiceLine[];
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
        `INSERT INTO invoices (number, date, due_date, customer_name, customer_business_id, customer_address, viitenumero, status, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'draft', ?)`,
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
      );
    const id = Number(res.lastInsertRowid);
    const lineStmt = db.prepare(
      "INSERT INTO invoice_lines (invoice_id, description, quantity, unit_price, vat_rate) VALUES (?, ?, ?, ?, ?)",
    );
    for (const line of payload.lines) {
      lineStmt.run(id, line.description, line.quantity, line.unit_price, line.vat_rate);
    }
    db.prepare("COMMIT").run();
    return { id, number, viitenumero: ref };
  } catch (err) {
    db.prepare("ROLLBACK").run();
    throw err;
  }
}
