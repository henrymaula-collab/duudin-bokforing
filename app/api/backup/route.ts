import { NextRequest, NextResponse } from "next/server";
import { maybeRunBackup, forceBackup, getBackupStatus } from "@/lib/backup";

export const runtime = "nodejs";
export const maxDuration = 300; // the first run may upload the whole image history

// POST — the daily backup trigger, called on app open (AppShell). Uploads at
// most once per day; body {force:true} (the Arkiv button) runs immediately.
export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as { force?: boolean };
  const result = body?.force ? await forceBackup() : await maybeRunBackup();
  return NextResponse.json(result);
}

// GET — cheap status: configured? last run? local file counts (no network).
export async function GET() {
  return NextResponse.json(getBackupStatus());
}
