// Second, INDEPENDENT cloud backup target: Neon Postgres, provisioned through
// the Vercel Marketplace as the "duudin-backup" resource on project
// duudin-bokforing.
//
// Why a second target at all: Supabase pauses a free project after ~7 days of
// inactivity, and a paused project is not a backup you can rely on finding.
// Neon only suspends the compute and wakes it on the next query — the data is
// never taken away — so this copy survives long quiet stretches.
//
// Two shapes live side by side because they answer different questions:
//
//   backup.snapshots / backup.images — raw bytes. A restore writes them straight
//     back to data/duudin.db and data/receipts/, byte-identical. This is the
//     actual disaster copy, and it is the one that matters.
//   mirror.<table>                   — every SQLite table replicated as a real
//     Postgres table, rebuilt from scratch each run, so the books can be queried
//     with plain SQL in the cloud without restoring anything first. Convenience,
//     not the safety net: it holds no receipt images.
//
// Env (see .env.local.example):
//   NEON_DATABASE_URL_UNPOOLED (preferred — a direct connection, no pgbouncer in
//   front of multi-megabyte bytea writes) or NEON_DATABASE_URL.
// Leave both unset to disable — every entry point no-ops with {configured:false}.

import { Pool, type PoolClient } from "@neondatabase/serverless";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { getDb, RECEIPTS_DIR, PROCESSED_DIR } from "@/lib/db";

export interface NeonBackupSummary {
  configured: boolean;
  dbUploaded: boolean; // backup.snapshots kind='latest' refreshed
  weeklySnapshot: boolean; // a dated kind='weekly' row was added this run
  dbSnapshotCount: number; // weekly snapshots now kept
  uploadedImages: number; // images newly written this run
  skippedImages: number; // images already present
  mirroredTables: number;
  mirroredRows: number;
  errors: string[];
}

export function neonUrl(): string | undefined {
  return process.env.NEON_DATABASE_URL_UNPOOLED || process.env.NEON_DATABASE_URL || undefined;
}

export function neonConfigured(): boolean {
  return Boolean(neonUrl());
}

// ── Small local helpers ────────────────────────────────────────────────────

/** Quote a Postgres identifier that came from SQLite's own catalog. */
function ident(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
}

function sha256(buf: Buffer): string {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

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

/** SQLite declared type → Postgres column type. The books only use these three. */
function pgTypeFor(sqliteType: string): string {
  const t = (sqliteType || "").toUpperCase();
  if (t.includes("INT")) return "bigint";
  if (t.includes("REAL") || t.includes("FLOA") || t.includes("DOUB")) return "double precision";
  if (t.includes("BLOB")) return "bytea";
  return "text";
}

const SCHEMA_DDL = `
CREATE SCHEMA IF NOT EXISTS backup;

CREATE TABLE IF NOT EXISTS backup.snapshots (
  kind      text        NOT NULL,             -- 'latest' | 'weekly'
  week_key  text        NOT NULL DEFAULT '',  -- '2026-W34' for weekly, '' for latest
  taken_at  timestamptz NOT NULL,
  byte_size integer     NOT NULL,
  sha256    text        NOT NULL,
  bytes     bytea       NOT NULL,
  PRIMARY KEY (kind, week_key)
);

CREATE TABLE IF NOT EXISTS backup.images (
  folder       text        NOT NULL,          -- 'receipts' | 'processed'
  name         text        NOT NULL,
  content_type text        NOT NULL,
  byte_size    integer     NOT NULL,
  sha256       text        NOT NULL,
  uploaded_at  timestamptz NOT NULL,
  bytes        bytea       NOT NULL,
  PRIMARY KEY (folder, name)
);
`;

// ── The two legs ───────────────────────────────────────────────────────────

/**
 * Raw bytes: the VACUUM INTO snapshot plus every receipt image the DB does not
 * have yet. Images are immutable (timestamp-random names), so presence by name
 * is a sufficient incremental check — same rule the Supabase leg uses.
 */
async function pushBytes(
  cl: PoolClient,
  snapshotPath: string,
  now: Date,
  weekKey: string,
  summary: NeonBackupSummary,
): Promise<void> {
  const iso = now.toISOString();

  // (a) DB snapshot → 'latest' (upserted) + one dated 'weekly' row per ISO week.
  const buf = fs.readFileSync(snapshotPath);
  const digest = sha256(buf);
  await cl.query(
    `INSERT INTO backup.snapshots (kind, week_key, taken_at, byte_size, sha256, bytes)
     VALUES ('latest', '', $1, $2, $3, $4)
     ON CONFLICT (kind, week_key) DO UPDATE
       SET taken_at = EXCLUDED.taken_at, byte_size = EXCLUDED.byte_size,
           sha256 = EXCLUDED.sha256, bytes = EXCLUDED.bytes`,
    [iso, buf.length, digest, buf],
  );
  summary.dbUploaded = true;

  const weekly = await cl.query(
    `INSERT INTO backup.snapshots (kind, week_key, taken_at, byte_size, sha256, bytes)
     VALUES ('weekly', $1, $2, $3, $4, $5)
     ON CONFLICT (kind, week_key) DO NOTHING`,
    [weekKey, iso, buf.length, digest, buf],
  );
  summary.weeklySnapshot = (weekly.rowCount ?? 0) > 0;

  const cnt = await cl.query(`SELECT count(*)::int AS n FROM backup.snapshots WHERE kind = 'weekly'`);
  summary.dbSnapshotCount = cnt.rows[0].n;

  // (b) Images — incremental by (folder, name). data/raw is transient, skipped.
  const have = new Set<string>();
  const existing = await cl.query(`SELECT folder, name FROM backup.images`);
  for (const r of existing.rows) have.add(`${r.folder}/${r.name}`);

  for (const { dir, folder } of [
    { dir: RECEIPTS_DIR, folder: "receipts" },
    { dir: PROCESSED_DIR, folder: "processed" },
  ]) {
    for (const name of listLocalFiles(dir)) {
      if (have.has(`${folder}/${name}`)) {
        summary.skippedImages++;
        continue;
      }
      try {
        const img = fs.readFileSync(path.join(dir, name));
        await cl.query(
          `INSERT INTO backup.images (folder, name, content_type, byte_size, sha256, uploaded_at, bytes)
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           ON CONFLICT (folder, name) DO NOTHING`,
          [folder, name, contentTypeFor(name), img.length, sha256(img), iso, img],
        );
        summary.uploadedImages++;
      } catch (e) {
        summary.errors.push(`neon ${folder}/${name}: ${(e as Error).message}`);
      }
    }
  }
}

/**
 * Queryable mirror: drop and rebuild the whole `mirror` schema from the live
 * SQLite catalog. Rebuilding beats diffing here — the books are ~150 rows, and
 * a fresh CREATE always matches the current SQLite schema even after a
 * migration adds a column. It runs inside the caller's transaction, so readers
 * never see a half-filled mirror.
 */
async function pushMirror(cl: PoolClient, summary: NeonBackupSummary): Promise<void> {
  const db = getDb();
  const tables = (
    db
      .prepare(
        `SELECT name FROM sqlite_master
          WHERE type = 'table' AND name NOT LIKE 'sqlite_%'
          ORDER BY name`,
      )
      .all() as { name: string }[]
  ).map((r) => r.name);

  await cl.query(`DROP SCHEMA IF EXISTS mirror CASCADE`);
  await cl.query(`CREATE SCHEMA mirror`);

  for (const table of tables) {
    const cols = db.prepare(`PRAGMA table_info(${ident(table)})`).all() as {
      name: string;
      type: string;
    }[];
    if (cols.length === 0) continue;

    const defs = cols.map((c) => `${ident(c.name)} ${pgTypeFor(c.type)}`).join(", ");
    await cl.query(`CREATE TABLE mirror.${ident(table)} (${defs})`);

    const rows = db.prepare(`SELECT * FROM ${ident(table)}`).all() as Record<string, unknown>[];
    if (rows.length === 0) {
      summary.mirroredTables++;
      continue;
    }

    // Batch the inserts, staying well under Postgres' 65535 bound-parameter cap.
    const colList = cols.map((c) => ident(c.name)).join(", ");
    const perBatch = Math.max(1, Math.floor(1000 / cols.length));
    for (let i = 0; i < rows.length; i += perBatch) {
      const batch = rows.slice(i, i + perBatch);
      const params: unknown[] = [];
      const tuples = batch.map((row) => {
        const slots = cols.map((c) => {
          const v = row[c.name];
          params.push(typeof v === "bigint" ? v.toString() : v);
          return `$${params.length}`;
        });
        return `(${slots.join(", ")})`;
      });
      await cl.query(`INSERT INTO mirror.${ident(table)} (${colList}) VALUES ${tuples.join(", ")}`, params);
    }
    summary.mirroredTables++;
    summary.mirroredRows += rows.length;
  }
}

// ── Entry point ────────────────────────────────────────────────────────────

/**
 * Push one already-taken SQLite snapshot to Neon. The caller owns the snapshot
 * file (backup.ts takes exactly one VACUUM INTO per run and hands the same file
 * to every target) and the ISO week key, so the two clouds always agree on
 * which week a dated snapshot belongs to.
 *
 * Everything runs in ONE transaction: either this Neon copy advances as a whole
 * or it stays exactly as it was. A failure here never touches the Supabase leg.
 */
export async function runNeonBackup(
  snapshotPath: string,
  now: Date,
  weekKey: string,
): Promise<NeonBackupSummary> {
  const summary: NeonBackupSummary = {
    configured: false,
    dbUploaded: false,
    weeklySnapshot: false,
    dbSnapshotCount: 0,
    uploadedImages: 0,
    skippedImages: 0,
    mirroredTables: 0,
    mirroredRows: 0,
    errors: [],
  };

  const url = neonUrl();
  if (!url) return summary;
  summary.configured = true;

  const pool = new Pool({ connectionString: url });
  let cl: PoolClient | null = null;
  try {
    cl = await pool.connect();
    await cl.query(SCHEMA_DDL); // idempotent, outside the data transaction
    await cl.query("BEGIN");
    await pushBytes(cl, snapshotPath, now, weekKey, summary);
    await pushMirror(cl, summary);
    await cl.query("COMMIT");
  } catch (e) {
    summary.errors.push(`neon: ${(e as Error).message}`);
    if (cl) {
      try {
        await cl.query("ROLLBACK");
      } catch {
        /* the connection is already gone — nothing was committed either way */
      }
    }
    // A failed Neon leg must not report partial success upstream.
    summary.dbUploaded = false;
    summary.weeklySnapshot = false;
    summary.uploadedImages = 0;
    summary.mirroredTables = 0;
    summary.mirroredRows = 0;
  } finally {
    if (cl) cl.release();
    await pool.end().catch(() => undefined);
  }

  return summary;
}
