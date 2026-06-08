import { NextResponse } from "next/server";
import { getAccounts } from "@/lib/db";

export const runtime = "nodejs";

export async function GET() {
  return NextResponse.json({ accounts: getAccounts() });
}
