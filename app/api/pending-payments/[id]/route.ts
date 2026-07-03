import { NextResponse } from "next/server";
import { getPendingPayment, deletePendingPayment } from "@/lib/inbox";
import { payInvoice } from "@/lib/invoices";
import { addVoucherDocument } from "@/lib/db";

export const runtime = "nodejs";

// POST — confirm a queued payment: mark the chosen invoice paid, then clear the row.
// Body: { invoice_id: number, paid_date?: string }.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const pending = getPendingPayment(Number(id));
    if (!pending) return NextResponse.json({ error: "Hittades inte." }, { status: 404 });

    const body = (await req.json().catch(() => ({}))) as { invoice_id?: number; paid_date?: string };
    const invoiceId = body.invoice_id ?? pending.matched_invoice_id;
    if (!invoiceId) {
      return NextResponse.json({ error: "Välj en faktura att markera som betald." }, { status: 400 });
    }

    const { voucherId, number } = payInvoice(invoiceId, body.paid_date || pending.paid_date || undefined);
    // The screenshot is the underlag for the settlement voucher — attach it.
    if (pending.receipt_file) {
      addVoucherDocument(voucherId, {
        stored_filename: pending.receipt_file,
        original_filename: pending.raw_filename,
        kind: "payment",
      });
    }
    deletePendingPayment(Number(id));
    return NextResponse.json({ ok: true, voucherId, invoiceNumber: number });
  } catch (err) {
    console.error("[pending-payments POST]", err);
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}

// DELETE — dismiss a queued payment without applying it.
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  deletePendingPayment(Number(id));
  return NextResponse.json({ ok: true });
}
