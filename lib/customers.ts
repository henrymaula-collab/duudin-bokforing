// Customer management — types, DB init, and data access.
// Uses its own `customers` table created idempotently via init().
// Import getDb() from "@/lib/db"; never modifies db.ts or lib/types.ts.
//
// "Asiakkaan tiedot" structure (mirrors Kitsas): a customer carries a structured
// postal address (street + postal code + city + country), contact details
// (phone + email), a billing method (Laskutustapa), and a per-customer payment
// term in days (Maksuaika) that drives the invoice due date. The legacy single
// `address` column is kept as a denormalized fallback for older rows.

import { getDb } from "@/lib/db";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

// Laskutustapa — billing method. Stored as a stable key; the UI maps to labels.
export type BillingMethod = "print" | "einvoice" | "email";

export interface Customer {
  id: number;
  name: string;
  business_id?: string | null;
  // Structured address ("Asiakkaan tiedot")
  street_address?: string | null; // Lähiosoite
  postal_code?: string | null; // Postinumero
  city?: string | null; // Postitoimipaikka
  country?: string | null; // Maa (default 'FI')
  // Contact
  phone?: string | null; // Puhelinnumero
  email?: string | null; // Sähköposti
  // Invoicing prefs
  billing_method?: string | null; // Laskutustapa: 'print' | 'einvoice' | 'email'
  payment_term_days?: number | null; // Maksuaika (days) → invoice due = date + term
  language: string; // 'fi' | 'sv' | 'en'
  address?: string | null; // legacy single-line address — kept for back-compat
  created_at: string;
}

export interface CustomerPayload {
  name: string;
  business_id?: string | null;
  street_address?: string | null;
  postal_code?: string | null;
  city?: string | null;
  country?: string | null; // defaults to 'FI'
  phone?: string | null;
  email?: string | null;
  billing_method?: string | null;
  payment_term_days?: number | null;
  language?: string; // defaults to 'fi'
  address?: string | null; // legacy single-line (composed) address snapshot
}

// ---------------------------------------------------------------------------
// DB init (idempotent — call at the top of every exported function)
// ---------------------------------------------------------------------------

function init(): void {
  const db = getDb();
  db.exec(`
    CREATE TABLE IF NOT EXISTS customers (
      id                INTEGER PRIMARY KEY AUTOINCREMENT,
      name              TEXT NOT NULL,
      business_id       TEXT,
      address           TEXT,
      street_address    TEXT,
      postal_code       TEXT,
      city              TEXT,
      country           TEXT NOT NULL DEFAULT 'FI',
      phone             TEXT,
      email             TEXT,
      billing_method    TEXT,
      payment_term_days INTEGER,
      language          TEXT NOT NULL DEFAULT 'fi',
      created_at        TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_customers_business_id ON customers(business_id);
  `);

  // Idempotent migrations for DBs created by an earlier version (single `address`).
  const cols = (db.prepare("PRAGMA table_info(customers)").all() as Array<{ name: string }>).map(
    (c) => c.name,
  );
  const addColumn = (name: string, ddl: string) => {
    if (!cols.includes(name)) db.exec(`ALTER TABLE customers ADD COLUMN ${ddl}`);
  };
  addColumn("street_address", "street_address TEXT");
  addColumn("postal_code", "postal_code TEXT");
  addColumn("city", "city TEXT");
  addColumn("country", "country TEXT NOT NULL DEFAULT 'FI'");
  addColumn("phone", "phone TEXT");
  addColumn("billing_method", "billing_method TEXT");
  addColumn("payment_term_days", "payment_term_days INTEGER");
}

// ---------------------------------------------------------------------------
// Row mapper
// ---------------------------------------------------------------------------

function rowToCustomer(r: Record<string, unknown>): Customer {
  return {
    id: r.id as number,
    name: r.name as string,
    business_id: (r.business_id as string) ?? null,
    street_address: (r.street_address as string) ?? null,
    postal_code: (r.postal_code as string) ?? null,
    city: (r.city as string) ?? null,
    country: (r.country as string) ?? "FI",
    phone: (r.phone as string) ?? null,
    email: (r.email as string) ?? null,
    billing_method: (r.billing_method as string) ?? null,
    payment_term_days: (r.payment_term_days as number) ?? null,
    language: (r.language as string) ?? "fi",
    address: (r.address as string) ?? null,
    created_at: r.created_at as string,
  };
}

// Normalize the country code: blank → 'FI'.
function normCountry(c?: string | null): string {
  const v = (c ?? "").trim();
  return v || "FI";
}

// ---------------------------------------------------------------------------
// CRUD
// ---------------------------------------------------------------------------

export function listCustomers(): Customer[] {
  init();
  const db = getDb();
  const rows = db
    .prepare("SELECT * FROM customers ORDER BY name COLLATE NOCASE")
    .all() as Array<Record<string, unknown>>;
  return rows.map(rowToCustomer);
}

export function getCustomer(id: number): Customer | null {
  init();
  const db = getDb();
  const row = db.prepare("SELECT * FROM customers WHERE id = ?").get(id) as
    | Record<string, unknown>
    | undefined;
  if (!row) return null;
  return rowToCustomer(row);
}

export function createCustomer(payload: CustomerPayload): { id: number } {
  init();
  const db = getDb();
  const res = db
    .prepare(
      `INSERT INTO customers
         (name, business_id, address, street_address, postal_code, city, country,
          phone, email, billing_method, payment_term_days, language)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      payload.name,
      payload.business_id ?? null,
      payload.address ?? null,
      payload.street_address ?? null,
      payload.postal_code ?? null,
      payload.city ?? null,
      normCountry(payload.country),
      payload.phone ?? null,
      payload.email ?? null,
      payload.billing_method ?? null,
      payload.payment_term_days ?? null,
      payload.language ?? "fi",
    );
  return { id: Number(res.lastInsertRowid) };
}

export function updateCustomer(id: number, payload: CustomerPayload): void {
  init();
  const db = getDb();
  db.prepare(
    `UPDATE customers SET
       name = ?, business_id = ?, address = ?, street_address = ?, postal_code = ?,
       city = ?, country = ?, phone = ?, email = ?, billing_method = ?,
       payment_term_days = ?, language = ?
     WHERE id = ?`,
  ).run(
    payload.name,
    payload.business_id ?? null,
    payload.address ?? null,
    payload.street_address ?? null,
    payload.postal_code ?? null,
    payload.city ?? null,
    normCountry(payload.country),
    payload.phone ?? null,
    payload.email ?? null,
    payload.billing_method ?? null,
    payload.payment_term_days ?? null,
    payload.language ?? "fi",
    id,
  );
}

export function deleteCustomer(id: number): void {
  init();
  const db = getDb();
  db.prepare("DELETE FROM customers WHERE id = ?").run(id);
}

// ---------------------------------------------------------------------------
// Upsert — used when creating an invoice so the customer is remembered.
//
// Resolution order:
//   1. Non-empty business_id match  → UPDATE details, return id.
//   2. Same name (COLLATE NOCASE) with no/empty business_id → UPDATE, return id.
//   3. No match → INSERT, return new id.
// ---------------------------------------------------------------------------

export function upsertCustomer(payload: CustomerPayload): number {
  init();
  const db = getDb();

  const hasBid = !!payload.business_id?.trim();
  const country = normCountry(payload.country);

  db.prepare("BEGIN").run();
  try {
    // --- Pass 1: business_id match ---
    if (hasBid) {
      const existing = db
        .prepare("SELECT id FROM customers WHERE business_id = ? LIMIT 1")
        .get(payload.business_id!.trim()) as { id: number } | undefined;

      if (existing) {
        db.prepare(
          `UPDATE customers SET
             name = ?, address = ?, street_address = ?, postal_code = ?, city = ?,
             country = ?, phone = ?, email = ?, billing_method = ?, payment_term_days = ?, language = ?
           WHERE id = ?`,
        ).run(
          payload.name,
          payload.address ?? null,
          payload.street_address ?? null,
          payload.postal_code ?? null,
          payload.city ?? null,
          country,
          payload.phone ?? null,
          payload.email ?? null,
          payload.billing_method ?? null,
          payload.payment_term_days ?? null,
          payload.language ?? "fi",
          existing.id,
        );
        db.prepare("COMMIT").run();
        return existing.id;
      }
    }

    // --- Pass 2: name match with no business_id ---
    const byName = db
      .prepare(
        `SELECT id FROM customers
         WHERE name = ? COLLATE NOCASE
           AND (business_id IS NULL OR business_id = '')
         LIMIT 1`,
      )
      .get(payload.name) as { id: number } | undefined;

    if (byName) {
      db.prepare(
        `UPDATE customers SET
           business_id = ?, address = ?, street_address = ?, postal_code = ?, city = ?,
           country = ?, phone = ?, email = ?, billing_method = ?, payment_term_days = ?, language = ?
         WHERE id = ?`,
      ).run(
        payload.business_id ?? null,
        payload.address ?? null,
        payload.street_address ?? null,
        payload.postal_code ?? null,
        payload.city ?? null,
        country,
        payload.phone ?? null,
        payload.email ?? null,
        payload.billing_method ?? null,
        payload.payment_term_days ?? null,
        payload.language ?? "fi",
        byName.id,
      );
      db.prepare("COMMIT").run();
      return byName.id;
    }

    // --- Pass 3: new customer ---
    const res = db
      .prepare(
        `INSERT INTO customers
           (name, business_id, address, street_address, postal_code, city, country,
            phone, email, billing_method, payment_term_days, language)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        payload.name,
        payload.business_id ?? null,
        payload.address ?? null,
        payload.street_address ?? null,
        payload.postal_code ?? null,
        payload.city ?? null,
        country,
        payload.phone ?? null,
        payload.email ?? null,
        payload.billing_method ?? null,
        payload.payment_term_days ?? null,
        payload.language ?? "fi",
      );
    db.prepare("COMMIT").run();
    return Number(res.lastInsertRowid);
  } catch (err) {
    db.prepare("ROLLBACK").run();
    throw err;
  }
}
