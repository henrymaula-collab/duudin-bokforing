import { NextResponse } from "next/server";
import { computeReports } from "@/lib/reports";

export const runtime = "nodejs";

export async function GET() {
  return NextResponse.json(computeReports());
}
