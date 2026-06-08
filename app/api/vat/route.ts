import { NextRequest, NextResponse } from "next/server";
import { computeVatReport } from "@/lib/vat";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const from = req.nextUrl.searchParams.get("from");
  const to = req.nextUrl.searchParams.get("to");
  return NextResponse.json(computeVatReport(from, to));
}
