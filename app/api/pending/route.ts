import { NextResponse } from "next/server";
import { listPending } from "@/lib/inbox";

export const runtime = "nodejs";

// GET — the review queue: receipts the batch wasn't confident enough to auto-book.
export async function GET() {
  return NextResponse.json({ pending: listPending() });
}
