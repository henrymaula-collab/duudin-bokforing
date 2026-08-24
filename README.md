# Duudin — local-first AI bookkeeping

A local-first bookkeeping app for a Finnish limited company (osakeyhtiö):
receipts → AI-extracted double-entry vouchers, invoicing with Finnish
*tilisiirto* giro (barcode + QR), VAT/ALV declaration underlag, and KPA-style
reports. Built with Next.js 15, React 19, Tailwind 4, Node's built-in SQLite,
and the Anthropic API.

**Local-first:** all your data (the SQLite database and receipt images) lives on
**your** machine under `data/` and never leaves it. There is no shared server
and no telemetry. The only outbound calls are to the Anthropic API (to read a
receipt) and — *if you opt in* — to your own Telegram/Supabase relay.

---

## Prerequisites

- **Node.js 24 or newer** (tested on Node 25). The app uses the built-in
  `node:sqlite` module, which is available **without any flag from Node 24**.
  On older Node it won't work.
- **pnpm** (`npm install -g pnpm`, or `corepack enable`).
- **An Anthropic API key** — required for the receipt-reading feature. Get one
  at <https://console.anthropic.com>. Cost is ~1 cent per receipt.
- **Google Chrome** — optional, only needed for the macOS desktop-app launcher
  (see below). The app itself runs in any browser.

## Setup

```bash
git clone https://github.com/henrymaula-collab/duudin-bokforing.git
cd duudin-bokforing
pnpm install
cp .env.local.example .env.local      # then edit .env.local (see below)
```

Edit `.env.local` and set at least your Anthropic key:

```
ANTHROPIC_API_KEY=sk-ant-...
```

The Telegram/Supabase variables are **optional** — leave them blank to disable
the Telegram receipt bot. The rest of the app works fine without them.

## Run

Development (live reload, slower — recompiles each page on first visit):

```bash
pnpm dev
```

Production (precompiled, fast — recommended for daily use):

```bash
pnpm build
pnpm start
```

Either way the app is at **http://localhost:3000**.

## First run

- The database `data/duudin.db` is created automatically and seeded with a lean
  Finnish chart of accounts (Liikekirjuri-based). Your books start empty.
- Go to **Inställningar** and fill in your company details (name, Y-tunnus,
  IBAN/BIC, address, VAT period). Invoices and reports pull from there.
- Upload your logo in Inställningar if you want it on invoices.

## Your data

- Everything is in `data/` (the SQLite DB + uploaded receipt/logo images). This
  folder is **gitignored** and stays on your machine — back it up yourself
  (Time Machine, a copy to cloud storage, etc.).
- `.env.local` (your API key + any secrets) is also gitignored. Never commit it.

## Updating

```bash
git pull
pnpm install        # in case dependencies changed
pnpm build          # if you run in production mode
```

Your `data/` and `.env.local` are untouched by updates.

## Optional: Telegram receipt bot

Photo a receipt → send to your Telegram bot → the app pulls it in and books it
on open. This needs your own Telegram bot + a small Supabase Edge Function
relay. It's an advanced, optional setup — see `.env.local.example` for the
variables. (Ask the maintainer for the relay template if you want it.)

## Optional: macOS desktop app

You can wrap the app as a double-clickable macOS `.app` that starts the server,
opens Duudin in its own window, and stops the server when you close it. This is
a personal convenience and is **not** part of the repo (its launcher hardcodes
an absolute path). Ask the maintainer for the launcher template if you want it.

## Backup & återställning

The app backs up automatically **once per day on open** (throttle key
`last_backup_run`; the Arkiv page has a "Säkerhetskopiera nu" button to run it
immediately). One `VACUUM INTO` snapshot per run is taken up front and handed to
every target, so they always hold the same bytes. Targets are **independent** —
each is skipped when its env is missing, and a failure in one never aborts the
others:

- **Supabase Storage**, bucket `duudin-backup` (private, created automatically;
  needs `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY`) receives
  `receipts/<file>` + `processed/<file>` (every receipt image, incremental by
  name) and `db/duudin-latest.db` plus one dated `db/duudin-YYYY-MM-DD.db` per
  ISO week as history.
- **Neon Postgres** (needs `NEON_DATABASE_URL_UNPOOLED`; see
  `lib/backup-neon.ts`) holds the same bytes in `backup.snapshots` (`kind`
  `latest` + one `weekly` row per ISO week) and `backup.images`, and *also*
  rebuilds a `mirror.<table>` copy of every SQLite table so the books can be
  queried with plain SQL without restoring anything. Supabase pauses a free
  project after ~7 days idle; Neon only suspends the compute, so this copy keeps
  working through long quiet stretches.
- **Local mirror** `~/DuudinBackup/duudin-latest.db` — a third copy outside the
  repo that Time Machine / iCloud can pick up.

Note the asymmetry: the `mirror.*` schema is a **convenience, not the safety
net** — it carries no receipt images and a restore from it would be a
reconstruction. Restore from the snapshot bytes.

**Restore** (new machine or lost `data/`): clone the repo, then download from
the bucket — `db/duudin-latest.db` → `data/duudin.db`, everything under
`receipts/` → `data/receipts/`, everything under `processed/` →
`data/processed/` — and start the app. Quick snippet (Node, with the same env):

```js
import { createClient } from "@supabase/supabase-js";
import fs from "node:fs";
const s = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const get = async (p, out) => fs.writeFileSync(out, Buffer.from(await (await s.storage.from("duudin-backup").download(p)).data.arrayBuffer()));
await get("db/duudin-latest.db", "data/duudin.db");
for (const dir of ["receipts", "processed"]) {
  fs.mkdirSync(`data/${dir}`, { recursive: true });
  for (const o of (await s.storage.from("duudin-backup").list(dir, { limit: 1000 })).data ?? [])
    await get(`${dir}/${o.name}`, `data/${dir}/${o.name}`);
}
```

Or the same from Neon (`@neondatabase/serverless`, with `NEON_DATABASE_URL_UNPOOLED`):

```js
import { Pool } from "@neondatabase/serverless";
import fs from "node:fs";
const pool = new Pool({ connectionString: process.env.NEON_DATABASE_URL_UNPOOLED });
const cl = await pool.connect();
const snap = (await cl.query("SELECT bytes FROM backup.snapshots WHERE kind='latest'")).rows[0];
fs.writeFileSync("data/duudin.db", Buffer.from(snap.bytes));
for (const r of (await cl.query("SELECT folder, name, bytes FROM backup.images")).rows) {
  fs.mkdirSync(`data/${r.folder}`, { recursive: true });
  fs.writeFileSync(`data/${r.folder}/${r.name}`, Buffer.from(r.bytes));
}
cl.release(); await pool.end();
```

Verify a restored snapshot before trusting it: `sqlite3 data/duudin.db "pragma
integrity_check"` should say `ok`, and the `sha256` column next to the bytes
lets you confirm the download was not truncated.

## Known limitations (pilot)

- **Single-tenant.** One set of books per install — there is no login or
  multi-user separation. Each person runs their own copy with their own `data/`.
- **Some Duudin-AB-isms.** The seeded company name and the AI bookkeeper's
  system prompt assume a website-agency Oy. Change the company in Inställningar;
  the AI still books correctly for other businesses but is tuned for that case.

## Stack

Next.js 15 · React 19 · Tailwind 4 · `node:sqlite` · `@anthropic-ai/sdk`
(`claude-opus-4-8`, forced tool use for structured vouchers).
