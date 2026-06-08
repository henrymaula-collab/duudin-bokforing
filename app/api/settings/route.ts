import { NextRequest, NextResponse } from "next/server";
import { getSettings, saveSettings } from "@/lib/db";

export const runtime = "nodejs";

export async function GET() {
  return NextResponse.json({ settings: getSettings() });
}

// POST { settings: { key: value, ... } } -> upsert, return the full settings.
export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { settings?: Record<string, string> };
    if (!body?.settings) {
      return NextResponse.json({ error: "Inga inställningar i förfrågan." }, { status: 400 });
    }
    saveSettings(body.settings);
    return NextResponse.json({ settings: getSettings() });
  } catch (err) {
    console.error("[settings] ", err);
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}
