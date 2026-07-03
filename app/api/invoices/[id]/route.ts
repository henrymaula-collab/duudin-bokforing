import { NextResponse } from "next/server";
import {
  getInvoice,
  computeTotals,
  computeVatBreakdown,
  bookInvoice,
  payInvoice,
  deleteInvoice,
  updateInvoice,
} from "@/lib/invoices";
import type { CreateInvoicePayload } from "@/lib/invoices";
import { upsertCustomer } from "@/lib/customers";
import { addVoucherDocument } from "@/lib/db";

export const runtime = "nodejs";

// Next 15: params is a Promise
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const invoice = getInvoice(Number(id));
    if (!invoice) {
      return NextResponse.json({ error: "Fakturan hittades inte." }, { status: 404 });
    }
    return NextResponse.json({
      invoice: {
        ...invoice,
        totals: computeTotals(invoice.lines),
        vatBreakdown: computeVatBreakdown(invoice.lines),
      },
    });
  } catch (err) {
    console.error("[invoices/[id] GET]", err);
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}

// PATCH — workflow actions on an invoice. Body: { action: "book" | "pay" }.
//   book → post the sales voucher (D 1701 / K 3000 + K 2939), status draft → sent
//   pay  → post the settlement voucher (D 1910 / K 1701),       status sent  → paid
export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const body = (await req.json().catch(() => ({}))) as {
      action?: string;
      paid_date?: string;
      receipt_file?: string; // stored payment-screenshot filename → attached to the settlement voucher
    };

    if (body.action === "book") {
      const { voucherId, number } = bookInvoice(Number(id));
      return NextResponse.json({ ok: true, voucherId, number });
    }

    if (body.action === "pay") {
      const now = new Date();
      const pad = (n: number) => String(n).padStart(2, "0");
      const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
      const { voucherId, number } = payInvoice(Number(id), body.paid_date || today);
      if (body.receipt_file) {
        addVoucherDocument(voucherId, { stored_filename: body.receipt_file, kind: "payment" });
      }
      return NextResponse.json({ ok: true, voucherId, number });
    }

    return NextResponse.json({ error: "Okänd åtgärd." }, { status: 400 });
  } catch (err) {
    // Guard violations (already booked / not booked yet) surface as 409.
    console.error("[invoices/[id] PATCH]", err);
    return NextResponse.json({ error: (err as Error).message }, { status: 409 });
  }
}

// PUT — update a DRAFT invoice (fields + lines). Remembers/updates the customer
// just like create does. Booked invoices are rejected by updateInvoice.
export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const body = (await req.json()) as { invoice?: CreateInvoicePayload };
    if (!body?.invoice) {
      return NextResponse.json({ error: "Inget faktura-objekt i förfrågan." }, { status: 400 });
    }
    const inv = body.invoice;
    let customerId = inv.customer_id ?? null;
    if (inv.customer_name?.trim()) {
      customerId = upsertCustomer({
        name: inv.customer_name,
        business_id: inv.customer_business_id,
        address: inv.customer_address,
        street_address: inv.customer_street_address ?? null,
        postal_code: inv.customer_postal_code ?? null,
        city: inv.customer_city ?? null,
        country: inv.customer_country ?? null,
        phone: inv.customer_phone ?? null,
        email: inv.customer_email ?? null,
        billing_method: inv.customer_billing_method ?? null,
        payment_term_days: inv.customer_payment_term_days ?? null,
        language: inv.language,
      });
    }
    updateInvoice(Number(id), { ...inv, customer_id: customerId });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[invoices/[id] PUT]", err);
    return NextResponse.json({ error: (err as Error).message }, { status: 409 });
  }
}

// DELETE — remove an invoice and any ledger vouchers it created (sale + payment).
export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const { number } = deleteInvoice(Number(id));
    return NextResponse.json({ ok: true, number });
  } catch (err) {
    console.error("[invoices/[id] DELETE]", err);
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}
