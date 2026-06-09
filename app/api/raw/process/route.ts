import { NextResponse } from "next/server";
import { processInbox } from "@/lib/inbox";

export const runtime = "nodejs";
export const maxDuration = 300; // a batch may run several Claude calls back-to-back

// POST — process every receipt in the inbox: read it with Claude, then
//   confidence >= AUTO_BOOK_CONFIDENCE → book the voucher automatically
//   confidence <  AUTO_BOOK_CONFIDENCE → queue it for manual review
// Either way the raw file is moved to data/processed/ so it is never booked twice.
// The actual work lives in lib/inbox.processInbox, shared verbatim with the
// weekly launchd job (scripts/process-inbox.ts).
export async function POST() {
  const summary = await processInbox();
  return NextResponse.json(summary);
}
