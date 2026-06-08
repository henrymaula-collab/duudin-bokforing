import { NextRequest, NextResponse } from "next/server";
import { listCustomers, createCustomer } from "@/lib/customers";
import type { CustomerPayload } from "@/lib/customers";

export const runtime = "nodejs";

export async function GET() {
  try {
    const customers = listCustomers();
    return NextResponse.json({ customers });
  } catch (err) {
    console.error("[customers GET]", err);
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { customer?: CustomerPayload };
    if (!body?.customer) {
      return NextResponse.json({ error: "Inget kund-objekt i förfrågan." }, { status: 400 });
    }
    const result = createCustomer(body.customer);
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    console.error("[customers POST]", err);
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}
