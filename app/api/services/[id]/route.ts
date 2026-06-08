import { NextRequest, NextResponse } from "next/server";
import { getService, updateService, deleteService } from "@/lib/services";
import type { ServicePayload } from "@/lib/services";

export const runtime = "nodejs";

// Next 15: params is a Promise
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const service = getService(Number(id));
    if (!service) {
      return NextResponse.json({ error: "Tjänsten hittades inte." }, { status: 404 });
    }
    return NextResponse.json({ service });
  } catch (err) {
    console.error("[services/[id] GET]", err);
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const body = (await req.json().catch(() => ({}))) as { service?: ServicePayload };
    if (!body?.service) {
      return NextResponse.json({ error: "Inget tjänst-objekt i förfrågan." }, { status: 400 });
    }
    updateService(Number(id), body.service);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[services/[id] PATCH]", err);
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    deleteService(Number(id));
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[services/[id] DELETE]", err);
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}
