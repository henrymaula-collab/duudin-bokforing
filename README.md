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

## Known limitations (pilot)

- **Single-tenant.** One set of books per install — there is no login or
  multi-user separation. Each person runs their own copy with their own `data/`.
- **Some Duudin-AB-isms.** The seeded company name and the AI bookkeeper's
  system prompt assume a website-agency Oy. Change the company in Inställningar;
  the AI still books correctly for other businesses but is tuned for that case.

## Stack

Next.js 15 · React 19 · Tailwind 4 · `node:sqlite` · `@anthropic-ai/sdk`
(`claude-opus-4-8`, forced tool use for structured vouchers).
