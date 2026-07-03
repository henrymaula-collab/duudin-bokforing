import { NextResponse } from "next/server";
import fs from "node:fs";
import { getDb, getVouchers, RECEIPTS_DIR } from "@/lib/db";
import { listInvoices, computeTotals } from "@/lib/invoices";
import { getBackupStatus } from "@/lib/backup";

export const runtime = "nodejs";

// Data source for the /arkiv page: every voucher (with its attached images),
// every invoice (with status + gross), the pending-queue counts, and the
// backup status — one JSON payload.

interface ArchiveDocument {
  file: string; // stored filename in data/receipts/ (serve via /api/receipt-image)
  original: string | null;
  description: string | null;
  kind: string | null;
}

function countTable(table: "pending_vouchers" | "pending_payments"): number {
  // The pending tables are created lazily by lib/inbox — they may not exist yet.
  try {
    return (getDb().prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
  } catch {
    return 0;
  }
}

// Attached documents per voucher. The upcoming `voucher_documents` table is
// queried first (a concurrent change is adding it — it may not exist yet);
// the legacy vouchers.receipt_path/receipt_filename columns are the fallback
// either way, so this works both before and after that change lands.
function documentsByVoucher(): Map<number, ArchiveDocument[]> {
  const map = new Map<number, ArchiveDocument[]>();
  try {
    const rows = getDb()
      .prepare("SELECT voucher_id, stored_filename, original_filename, description, kind FROM voucher_documents ORDER BY id")
      .all() as Array<Record<string, unknown>>;
    for (const r of rows) {
      const vid = r.voucher_id as number;
      const list = map.get(vid) ?? [];
      list.push({
        file: r.stored_filename as string,
        original: (r.original_filename as string) ?? null,
        description: (r.description as string) ?? null,
        kind: (r.kind as string) ?? null,
      });
      map.set(vid, list);
    }
  } catch {
    // Table not created yet — the legacy columns below cover it.
  }
  return map;
}

export async function GET() {
  const docs = documentsByVoucher();
  // Invoice-born vouchers have no image by design — the invoice IS the underlag.
  // Map voucher-id → its invoice so the UI can link there instead of showing "—".
  const allInvoices = listInvoices();
  const invoiceByVoucher = new Map<number, { id: number; number: number; role: "sale" | "payment" }>();
  for (const i of allInvoices) {
    if (i.voucher_id) invoiceByVoucher.set(i.voucher_id, { id: i.id, number: i.number, role: "sale" });
    if (i.payment_voucher_id) invoiceByVoucher.set(i.payment_voucher_id, { id: i.id, number: i.number, role: "payment" });
  }

  const vouchers = getVouchers().map((v) => ({
    id: v.id,
    date: v.date,
    counterparty: v.counterparty ?? null,
    description: v.description ?? null,
    total_gross: v.total_gross,
    invoice: invoiceByVoucher.get(v.id) ?? null,
    documents:
      docs.get(v.id) ??
      (v.receipt_path
        ? [{ file: v.receipt_path, original: v.receipt_filename ?? null, description: null, kind: null }]
        : []),
  }));

  const invoices = allInvoices.map((i) => ({
    id: i.id,
    number: i.number,
    date: i.date,
    due_date: i.due_date,
    customer_name: i.customer_name,
    gross: Math.round(computeTotals(i.lines).gross * 100) / 100,
    status: i.status,
  }));

  const images = fs.existsSync(RECEIPTS_DIR)
    ? fs.readdirSync(RECEIPTS_DIR).filter((n) => !n.startsWith(".")).length
    : 0;

  return NextResponse.json({
    vouchers,
    invoices,
    images,
    pending: { vouchers: countTable("pending_vouchers"), payments: countTable("pending_payments") },
    backup: getBackupStatus(),
  });
}
