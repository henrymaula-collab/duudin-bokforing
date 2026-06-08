// Service / price-list preset management — types, DB init, and data access.
// Uses its own table (services) created idempotently via init().
// Import getDb() from "@/lib/db"; never modifies db.ts or lib/types.ts.

import { getDb } from "@/lib/db";

// ---------------------------------------------------------------------------
// Types (exported so pages and API routes can use them without touching lib/types.ts)
// ---------------------------------------------------------------------------

export interface Service {
  id: number;
  name: string;
  description?: string | null;
  unit: string;          // short label: "h", "kpl", "kk", "pcs", "st", …
  unit_price: number;    // net price per unit in EUR (VAT excluded)
  vat_rate: number;      // e.g. 25.5, 14, 10, 0
  created_at: string;    // ISO datetime from SQLite
}

export interface ServicePayload {
  name: string;
  description?: string | null;
  unit?: string;
  unit_price?: number;
  vat_rate?: number;
}

// ---------------------------------------------------------------------------
// DB init (idempotent — call at the top of every exported function)
// ---------------------------------------------------------------------------

function init(): void {
  const db = getDb();

  db.exec(`
    CREATE TABLE IF NOT EXISTS services (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      name        TEXT    NOT NULL,
      description TEXT,
      unit        TEXT    NOT NULL DEFAULT 'kpl',
      unit_price  REAL    NOT NULL DEFAULT 0,
      vat_rate    REAL    NOT NULL DEFAULT 25.5,
      created_at  TEXT    NOT NULL DEFAULT (datetime('now'))
    );
  `);

  // Seed two generic example services only when the table is empty.
  // These are fully editable and deletable by the user.
  const count = (db.prepare("SELECT COUNT(*) AS n FROM services").get() as { n: number }).n;
  if (count === 0) {
    db.exec(`
      INSERT INTO services (name, description, unit, unit_price, vat_rate) VALUES
        ('Konsultointi / Konsultation', 'Asiantuntijatyö tunneittain', 'h', 20, 25.5),
        ('Verkkokehitys / Webbutveckling', 'Sivuston suunnittelu ja toteutus', 'h', 85, 25.5);
    `);
  }
}

// ---------------------------------------------------------------------------
// Row mapper
// ---------------------------------------------------------------------------

function rowToService(r: Record<string, unknown>): Service {
  return {
    id: r.id as number,
    name: r.name as string,
    description: (r.description as string | null) ?? null,
    unit: r.unit as string,
    unit_price: r.unit_price as number,
    vat_rate: r.vat_rate as number,
    created_at: r.created_at as string,
  };
}

// ---------------------------------------------------------------------------
// CRUD
// ---------------------------------------------------------------------------

/** Return all services ordered by name (case-insensitive). */
export function listServices(): Service[] {
  init();
  const db = getDb();
  const rows = db
    .prepare("SELECT * FROM services ORDER BY name COLLATE NOCASE")
    .all() as Array<Record<string, unknown>>;
  return rows.map(rowToService);
}

/** Return a single service by id, or null if not found. */
export function getService(id: number): Service | null {
  init();
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM services WHERE id = ?")
    .get(id) as Record<string, unknown> | undefined;
  if (!row) return null;
  return rowToService(row);
}

/** Insert a new service and return its new id. */
export function createService(payload: ServicePayload): { id: number } {
  init();
  const db = getDb();

  db.prepare("BEGIN").run();
  try {
    const res = db
      .prepare(
        `INSERT INTO services (name, description, unit, unit_price, vat_rate)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .run(
        payload.name,
        payload.description ?? null,
        payload.unit ?? "kpl",
        payload.unit_price ?? 0,
        payload.vat_rate ?? 25.5,
      );
    db.prepare("COMMIT").run();
    return { id: Number(res.lastInsertRowid) };
  } catch (err) {
    db.prepare("ROLLBACK").run();
    throw err;
  }
}

/** Update an existing service (partial — only provided fields are changed). */
export function updateService(id: number, payload: ServicePayload): void {
  init();
  const db = getDb();

  db.prepare("BEGIN").run();
  try {
    db.prepare(
      `UPDATE services
       SET name        = COALESCE(?, name),
           description = CASE WHEN ? IS NOT NULL THEN ? ELSE description END,
           unit        = COALESCE(?, unit),
           unit_price  = COALESCE(?, unit_price),
           vat_rate    = COALESCE(?, vat_rate)
       WHERE id = ?`,
    ).run(
      payload.name ?? null,
      // description: pass the value twice so the CASE branch can read it
      payload.description !== undefined ? payload.description : null,
      payload.description !== undefined ? payload.description : null,
      payload.unit ?? null,
      payload.unit_price ?? null,
      payload.vat_rate ?? null,
      id,
    );
    db.prepare("COMMIT").run();
  } catch (err) {
    db.prepare("ROLLBACK").run();
    throw err;
  }
}

/** Delete a service by id. No-op if the id does not exist. */
export function deleteService(id: number): void {
  init();
  const db = getDb();
  db.prepare("DELETE FROM services WHERE id = ?").run(id);
}
