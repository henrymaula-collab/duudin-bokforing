import { NextRequest, NextResponse } from "next/server";
import { listInvoices, createInvoice, computeTotals } from "@/lib/invoices";
import type { CreateInvoicePayload } from "@/lib/invoices";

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
    const result = createInvoice(body.invoice);
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    console.error("[invoices POST]", err);
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}
