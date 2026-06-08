import { NextResponse } from "next/server";
import { getCustomer, updateCustomer, deleteCustomer } from "@/lib/customers";
import type { CustomerPayload } from "@/lib/customers";

export const runtime = "nodejs";

// Next 15: params is a Promise
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const customer = getCustomer(Number(id));
    if (!customer) {
      return NextResponse.json({ error: "Kunden hittades inte." }, { status: 404 });
    }
    return NextResponse.json({ customer });
  } catch (err) {
    console.error("[customers/[id] GET]", err);
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const body = (await req.json()) as { customer?: CustomerPayload };
    if (!body?.customer) {
      return NextResponse.json({ error: "Inget kund-objekt i förfrågan." }, { status: 400 });
    }
    updateCustomer(Number(id), body.customer);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[customers/[id] PATCH]", err);
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    deleteCustomer(Number(id));
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[customers/[id] DELETE]", err);
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}
