import { NextResponse } from "next/server";
import { syncTelegramReceipts } from "@/lib/telegram";

export const runtime = "nodejs";
export const maxDuration = 120; // downloads several images from Telegram back-to-back

// POST — pull receipts sent to the Telegram bot down into the local hög (data/raw/).
// Called by AppShell on app open, BEFORE booking. No-op (configured:false) until the
// Telegram/Supabase env is set in .env.local.
export async function POST() {
  const result = await syncTelegramReceipts();
  return NextResponse.json(result);
}
