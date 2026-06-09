import { NextResponse } from "next/server";
import { maybeAutorunInbox } from "@/lib/inbox";

export const runtime = "nodejs";
export const maxDuration = 300; // a due batch may run several Claude calls back-to-back

// POST — the in-app weekly trigger. Called when the app is opened (AppShell).
// Books the receipt hög only when it is due (≥ 7 days since the last run) AND
// non-empty; otherwise it returns immediately with no Claude call (zero cost).
// This replaces a launchd cron, which macOS TCC blocks from reading data/ under
// ~/Documents — here the work runs inside the already-authorised app process.
export async function POST() {
  const result = await maybeAutorunInbox();
  return NextResponse.json(result);
}
