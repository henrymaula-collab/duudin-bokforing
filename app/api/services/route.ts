import { NextRequest, NextResponse } from "next/server";
import { listServices, createService } from "@/lib/services";
import type { ServicePayload } from "@/lib/services";

export const runtime = "nodejs";

export async function GET() {
  try {
    const services = listServices();
    return NextResponse.json({ services });
  } catch (err) {
    console.error("[services GET]", err);
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { service?: ServicePayload };
    if (!body?.service) {
      return NextResponse.json({ error: "Inget tjänst-objekt i förfrågan." }, { status: 400 });
    }
    const result = createService(body.service);
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    console.error("[services POST]", err);
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}
