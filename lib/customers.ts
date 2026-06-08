// Customer management — types, DB init, and data access.
// Uses its own `customers` table created idempotently via init().
// Import getDb() from "@/lib/db"; never modifies db.ts or lib/types.ts.

import { getDb } from "@/lib/db";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface Customer {
  id: number;
  name: string;
  business_id?: string | null;
  address?: string | null;
  email?: string | null;
  language: string; // 'fi' | 'sv' | 'en'
  created_at: string;
}

export interface CustomerPayload {
  name: string;
  business_id?: string | null;
  address?: string | null;
  email?: string | null;
  language?: string; // defaults to 'fi'
}

// ---------------------------------------------------------------------------
// DB init (idempotent — call at the top of every exported function)
// ---------------------------------------------------------------------------

function init(): void {
  const db = getDb();
  db.exec(`
    CREATE TABLE IF NOT EXISTS customers (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      name        TEXT NOT NULL,
      business_id TEXT,
      address     TEXT,
      email       TEXT,
      language    TEXT NOT NULL DEFAULT 'fi',
      created_at  TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_customers_business_id ON customers(business_id);
  `);
}

// ---------------------------------------------------------------------------
// Row mapper
// ---------------------------------------------------------------------------

function rowToCustomer(r: Record<string, unknown>): Customer {
  return {
    id: r.id as number,
    name: r.name as string,
    business_id: (r.business_id as string) ?? null,
    address: (r.address as string) ?? null,
    email: (r.email as string) ?? null,
    language: (r.language as string) ?? "fi",
    created_at: r.created_at as string,
  };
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
      `INSERT INTO customers (name, business_id, address, email, language)
       VALUES (?, ?, ?, ?, ?)`,
    )
    .run(
      payload.name,
      payload.business_id ?? null,
      payload.address ?? null,
      payload.email ?? null,
      payload.language ?? "fi",
    );
  return { id: Number(res.lastInsertRowid) };
}

export function updateCustomer(id: number, payload: CustomerPayload): void {
  init();
  const db = getDb();
  db.prepare(
    `UPDATE customers
     SET name = ?, business_id = ?, address = ?, email = ?, language = ?
     WHERE id = ?`,
  ).run(
    payload.name,
    payload.business_id ?? null,
    payload.address ?? null,
    payload.email ?? null,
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
//   1. Non-empty business_id match  → UPDATE name/address/email/language, return id.
//   2. Same name (COLLATE NOCASE) with no/empty business_id → UPDATE, return id.
//   3. No match → INSERT, return new id.
// ---------------------------------------------------------------------------

export function upsertCustomer(payload: CustomerPayload): number {
  init();
  const db = getDb();

  const hasBid = !!payload.business_id?.trim();

  db.prepare("BEGIN").run();
  try {
    // --- Pass 1: business_id match ---
    if (hasBid) {
      const existing = db
        .prepare("SELECT id FROM customers WHERE business_id = ? LIMIT 1")
        .get(payload.business_id!.trim()) as { id: number } | undefined;

      if (existing) {
        db.prepare(
          `UPDATE customers
           SET name = ?, address = ?, email = ?, language = ?
           WHERE id = ?`,
        ).run(
          payload.name,
          payload.address ?? null,
          payload.email ?? null,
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
        `UPDATE customers
         SET business_id = ?, address = ?, email = ?, language = ?
         WHERE id = ?`,
      ).run(
        payload.business_id ?? null,
        payload.address ?? null,
        payload.email ?? null,
        payload.language ?? "fi",
        byName.id,
      );
      db.prepare("COMMIT").run();
      return byName.id;
    }

    // --- Pass 3: new customer ---
    const res = db
      .prepare(
        `INSERT INTO customers (name, business_id, address, email, language)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .run(
        payload.name,
        payload.business_id ?? null,
        payload.address ?? null,
        payload.email ?? null,
        payload.language ?? "fi",
      );
    db.prepare("COMMIT").run();
    return Number(res.lastInsertRowid);
  } catch (err) {
    db.prepare("ROLLBACK").run();
    throw err;
  }
}
