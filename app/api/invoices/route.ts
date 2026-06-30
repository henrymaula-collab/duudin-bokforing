import { NextRequest, NextResponse } from "next/server";
import { listInvoices, createInvoice, computeTotals } from "@/lib/invoices";
import type { CreateInvoicePayload } from "@/lib/invoices";
import { upsertCustomer } from "@/lib/customers";

export const runtime = "nodejs";

export async function GET() {
  try {
    const invoices = listInvoices().map((inv) => ({
      ...inv,
      totals: computeTotals(inv.lines),
    }));
    return NextResponse.json({ invoices });
  } catch (err) {
    console.error("[invoices GET]", err);
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { invoice?: CreateInvoicePayload };
    if (!body?.invoice) {
      return NextResponse.json({ error: "Inget faktura-objekt i förfrågan." }, { status: 400 });
    }
    const invoice = body.invoice;

    // Remember/update the customer so it can be picked next time, and link the
    // invoice to the resulting customer id (overriding any client-sent id).
    if (invoice.customer_name?.trim()) {
      const customerId = upsertCustomer({
        name: invoice.customer_name.trim(),
        business_id: invoice.customer_business_id ?? null,
        address: invoice.customer_address ?? null,
        street_address: invoice.customer_street_address ?? null,
        postal_code: invoice.customer_postal_code ?? null,
        city: invoice.customer_city ?? null,
        country: invoice.customer_country ?? null,
        phone: invoice.customer_phone ?? null,
        email: invoice.customer_email ?? null,
        billing_method: invoice.customer_billing_method ?? null,
        payment_term_days: invoice.customer_payment_term_days ?? null,
        language: invoice.language,
      });
      invoice.customer_id = customerId;
    }

    const result = createInvoice(invoice);
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    console.error("[invoices POST]", err);
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}
