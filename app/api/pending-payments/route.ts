import { NextResponse } from "next/server";
import { listPendingPayments } from "@/lib/inbox";

export const runtime = "nodejs";

// GET — payment confirmations awaiting a one-click confirm (couldn't be auto-applied).
export async function GET() {
  return NextResponse.json({ payments: listPendingPayments() });
}
