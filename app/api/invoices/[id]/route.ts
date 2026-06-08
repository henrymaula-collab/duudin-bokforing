import { NextResponse } from "next/server";
import { getInvoice, computeTotals, computeVatBreakdown } from "@/lib/invoices";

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
