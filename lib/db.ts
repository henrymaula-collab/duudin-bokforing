// Local-first storage using Node's built-in SQLite (node:sqlite).
// No native build step — works out of the box on Node 22+. The database file
// lives next to the app in ./data/duudin.db (gitignored — it holds real
// financial data and never leaves the machine except as an explicit backup).
// Receipt images are stored as files in ./data/receipts/ (also gitignored).

import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import fs from "node:fs";
import { CHART } from "./chart";
import type { Account, SavedVoucher, Settings, VoucherDocument, VoucherProposal } from "./types";

const DATA_DIR = path.join(process.cwd(), "data");
const DB_PATH = path.join(DATA_DIR, "duudin.db");
export const RECEIPTS_DIR = path.join(DATA_DIR, "receipts");
// Inbox ("hög"): drop receipts here without AI; a batch run books them later.
export const RAW_DIR = path.join(DATA_DIR, "raw");
export const PROCESSED_DIR = path.join(DATA_DIR, "processed");

// Default settings seeded on first run. Henry fills the blanks in the UI.
const DEFAULT_SETTINGS: Settings = {
  company_name: "Duudin AB",
  business_id: "", // Y-tunnus
  iban: "",
  bic: "",
  address: "",
  home_municipality: "",
  vat_liable: "true",
  vat_period: "quarter", // month | quarter | year
  fiscal_year_start: "",
  fiscal_year_end: "",
  default_sales_account: "3000",
  default_bank_account: "1910",
  // Invoice / sender presentation
  logo_path: "", // uploaded logo filename in data/ (shown on invoices + reports; text always shows too)
  invoice_show_logo: "false", // "true" | "false" — toggle the logo on the invoice document (company name always shows); off by default
  bank_name: "", // e.g. "S-Pankki" — printed on the tilisiirto giro block
  email: "", // sender email shown on invoices
  homepage: "", // sender website shown on invoices
  invoice_default_language: "fi", // fi | sv | en — default for a new invoice when the customer has none
  penalty_interest_default: "", // viivästyskorko % prefilled on new invoices (e.g. "8")
  complaint_days_default: "", // huomautusaika in days (e.g. "8")
  due_days_default: "14", // default payment terms in days (e.g. "14")
  // Cards the AI bookkeeper knows as FACTS (JSON array of {last4,label,type}).
  // Prevents guessing: ****8312 is Duudin AB's Holvi company debit card, NOT private.
  known_cards: '[{"last4":"8312","label":"Holvi Kostnadskort (Virtual Debit)","type":"company_card"}]',
};

// Cache the connection across Next.js dev hot-reloads.
const globalForDb = globalThis as unknown as { __duudinDb?: DatabaseSync };

function init(): DatabaseSync {
  fs.mkdirSync(RECEIPTS_DIR, { recursive: true });
  fs.mkdirSync(RAW_DIR, { recursive: true });
  fs.mkdirSync(PROCESSED_DIR, { recursive: true });
  const db = new DatabaseSync(DB_PATH);
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = ON;");
  // The weekly launchd inbox job opens its own connection to this same WAL DB.
  // busy_timeout makes either process wait (instead of throwing SQLITE_BUSY) if
  // the other holds a brief write lock at the same moment.
  db.exec("PRAGMA busy_timeout = 5000;");

  db.exec(`
    CREATE TABLE IF NOT EXISTS accounts (
      number      INTEGER PRIMARY KEY,
      name        TEXT NOT NULL,
      name_sv     TEXT,
      kind        TEXT NOT NULL,
      grp         TEXT,
      vat_default REAL
    );
    CREATE TABLE IF NOT EXISTS vouchers (
      id               INTEGER PRIMARY KEY AUTOINCREMENT,
      date             TEXT NOT NULL,
      counterparty     TEXT,
      counterparty_vat TEXT,
      description      TEXT,
      total_gross      REAL,
      payment_method   TEXT,
      notes            TEXT,
      receipt_filename TEXT,
      receipt_path     TEXT,
      created_at       TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS voucher_entries (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      voucher_id   INTEGER NOT NULL REFERENCES vouchers(id) ON DELETE CASCADE,
      account      INTEGER NOT NULL,
      account_name TEXT,
      debit        REAL NOT NULL DEFAULT 0,
      credit       REAL NOT NULL DEFAULT 0,
      vat_rate     REAL
    );
    CREATE INDEX IF NOT EXISTS idx_entries_voucher ON voucher_entries(voucher_id);
    CREATE TABLE IF NOT EXISTS voucher_documents (
      id                INTEGER PRIMARY KEY AUTOINCREMENT,
      voucher_id        INTEGER NOT NULL REFERENCES vouchers(id) ON DELETE CASCADE,
      stored_filename   TEXT NOT NULL,
      original_filename TEXT,
      description       TEXT,
      kind              TEXT,
      created_at        TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_documents_voucher ON voucher_documents(voucher_id);
    CREATE TABLE IF NOT EXISTS settings (
      key   TEXT PRIMARY KEY,
      value TEXT
    );
  `);

  migrate(db);
  seedAccounts(db);
  seedSettings(db);
  return db;
}

// Idempotent column additions for databases created by an earlier version.
function migrate(db: DatabaseSync): void {
  const cols = (db.prepare("PRAGMA table_info(vouchers)").all() as Array<{ name: string }>).map((c) => c.name);
  if (!cols.includes("receipt_path")) {
    db.exec("ALTER TABLE vouchers ADD COLUMN receipt_path TEXT");
  }
  // Backfill voucher_documents from the legacy single-image columns (idempotent:
  // only vouchers that have an image but no document rows yet).
  db.exec(`
    INSERT INTO voucher_documents (voucher_id, stored_filename, original_filename, kind)
    SELECT v.id, v.receipt_path, v.receipt_filename, 'receipt'
    FROM vouchers v
    WHERE v.receipt_path IS NOT NULL AND v.receipt_path != ''
      AND NOT EXISTS (SELECT 1 FROM voucher_documents d WHERE d.voucher_id = v.id);
  `);
}

function seedAccounts(db: DatabaseSync): void {
  const count = (db.prepare("SELECT COUNT(*) AS n FROM accounts").get() as { n: number }).n;
  if (count > 0) return;
  const stmt = db.prepare(
    "INSERT INTO accounts (number, name, name_sv, kind, grp, vat_default) VALUES (?, ?, ?, ?, ?, ?)",
  );
  db.prepare("BEGIN").run();
  for (const a of CHART) stmt.run(a.number, a.name, a.nameSv, a.kind, a.group, a.vatDefault);
  db.prepare("COMMIT").run();
}

function seedSettings(db: DatabaseSync): void {
  // INSERT OR IGNORE is additive + idempotent: seeds defaults on a fresh DB and
  // backfills newly-introduced keys on an existing one, without overwriting real values.
  const stmt = db.prepare("INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)");
  db.prepare("BEGIN").run();
  for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) stmt.run(k, v);
  db.prepare("COMMIT").run();
}

export function getDb(): DatabaseSync {
  if (!globalForDb.__duudinDb) globalForDb.__duudinDb = init();
  return globalForDb.__duudinDb;
}

export function getAccounts(): Account[] {
  return getDb()
    .prepare("SELECT number, name, name_sv AS nameSv, kind, grp AS \"group\", vat_default AS vatDefault FROM accounts ORDER BY number")
    .all() as unknown as Account[];
}

export function getSettings(): Settings {
  const rows = getDb().prepare("SELECT key, value FROM settings").all() as Array<{ key: string; value: string }>;
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
}

export function saveSettings(partial: Settings): void {
  const db = getDb();
  const stmt = db.prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value");
  db.prepare("BEGIN").run();
  for (const [k, v] of Object.entries(partial)) stmt.run(k, String(v ?? ""));
  db.prepare("COMMIT").run();
}

// A document to attach when inserting a voucher (see VoucherDocument in types).
export interface VoucherDocumentInput {
  stored_filename: string;
  original_filename?: string | null;
  description?: string | null;
  kind?: string | null;
}

export function insertVoucher(
  p: VoucherProposal,
  receiptFilename?: string,
  receiptPath?: string,
  documents?: VoucherDocumentInput[],
): number {
  const db = getDb();
  // The legacy single-image columns mirror the FIRST document for back-compat.
  const docs: VoucherDocumentInput[] =
    documents && documents.length > 0
      ? documents
      : receiptPath
        ? [{ stored_filename: receiptPath, original_filename: receiptFilename ?? null, kind: "receipt" }]
        : [];
  const legacyPath = receiptPath ?? docs[0]?.stored_filename ?? null;
  const legacyName = receiptFilename ?? docs[0]?.original_filename ?? null;
  db.prepare("BEGIN").run();
  try {
    const res = db
      .prepare(
        `INSERT INTO vouchers (date, counterparty, counterparty_vat, description, total_gross, payment_method, notes, receipt_filename, receipt_path)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        p.date,
        p.counterparty,
        p.counterparty_vat ?? null,
        p.description,
        p.total_gross,
        p.payment_method,
        p.notes ?? null,
        legacyName,
        legacyPath,
      );
    const voucherId = Number(res.lastInsertRowid);
    const entryStmt = db.prepare(
      "INSERT INTO voucher_entries (voucher_id, account, account_name, debit, credit, vat_rate) VALUES (?, ?, ?, ?, ?, ?)",
    );
    for (const e of p.entries) {
      entryStmt.run(voucherId, e.account, e.account_name, e.debit || 0, e.credit || 0, e.vat_rate ?? null);
    }
    const docStmt = db.prepare(
      "INSERT INTO voucher_documents (voucher_id, stored_filename, original_filename, description, kind) VALUES (?, ?, ?, ?, ?)",
    );
    for (const d of docs) {
      docStmt.run(voucherId, d.stored_filename, d.original_filename ?? null, d.description ?? null, d.kind ?? null);
    }
    db.prepare("COMMIT").run();
    return voucherId;
  } catch (err) {
    db.prepare("ROLLBACK").run();
    throw err;
  }
}

export function deleteVoucher(id: number): void {
  const db = getDb();
  db.prepare("BEGIN").run();
  try {
    // If an invoice pointed at this voucher, revert its status so it stays consistent.
    // (invoices.voucher_id is a plain column, not an FK, so we unlink it manually.)
    const hasInvoices = db
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='invoices'")
      .get();
    if (hasInvoices) {
      db.prepare("UPDATE invoices SET voucher_id = NULL, status = 'draft' WHERE voucher_id = ?").run(id);
      db.prepare("UPDATE invoices SET payment_voucher_id = NULL, status = 'sent' WHERE payment_voucher_id = ?").run(id);
    }
    db.prepare("DELETE FROM vouchers WHERE id = ?").run(id); // voucher_entries cascade via FK
    db.prepare("COMMIT").run();
  } catch (err) {
    db.prepare("ROLLBACK").run();
    throw err;
  }
}

/** Attach a document to an existing voucher (e.g. the payment screenshot that settled an invoice). */
export function addVoucherDocument(voucherId: number, d: VoucherDocumentInput): void {
  getDb()
    .prepare(
      "INSERT INTO voucher_documents (voucher_id, stored_filename, original_filename, description, kind) VALUES (?, ?, ?, ?, ?)",
    )
    .run(voucherId, d.stored_filename, d.original_filename ?? null, d.description ?? null, d.kind ?? null);
}

export function getVoucherDocuments(voucherId: number): VoucherDocument[] {
  return getDb()
    .prepare(
      "SELECT id, stored_filename, original_filename, description, kind FROM voucher_documents WHERE voucher_id = ? ORDER BY id",
    )
    .all(voucherId) as unknown as VoucherDocument[];
}

export function getVouchers(): SavedVoucher[] {
  const db = getDb();
  const vouchers = db.prepare("SELECT * FROM vouchers ORDER BY date DESC, id DESC").all() as Array<Record<string, unknown>>;
  const entryStmt = db.prepare("SELECT account, account_name, debit, credit, vat_rate FROM voucher_entries WHERE voucher_id = ?");
  const docStmt = db.prepare(
    "SELECT id, stored_filename, original_filename, description, kind FROM voucher_documents WHERE voucher_id = ? ORDER BY id",
  );
  return vouchers.map((v) => ({
    id: v.id as number,
    date: v.date as string,
    counterparty: v.counterparty as string,
    counterparty_vat: (v.counterparty_vat as string) ?? null,
    description: v.description as string,
    total_gross: v.total_gross as number,
    payment_method: v.payment_method as SavedVoucher["payment_method"],
    notes: (v.notes as string) ?? null,
    confidence: 1,
    created_at: v.created_at as string,
    receipt_filename: (v.receipt_filename as string) ?? null,
    receipt_path: (v.receipt_path as string) ?? null,
    documents: docStmt.all(v.id as number) as unknown as VoucherDocument[],
    entries: entryStmt.all(v.id as number).map((e) => {
      const row = e as Record<string, unknown>;
      return {
        account: row.account as number,
        account_name: row.account_name as string,
        debit: row.debit as number,
        credit: row.credit as number,
        vat_rate: (row.vat_rate as number) ?? null,
      };
    }),
  }));
}
