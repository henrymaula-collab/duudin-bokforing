import { NextRequest, NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";
import { RAW_DIR } from "@/lib/db";
import { mediaTypeForExt } from "@/lib/inbox";

export const runtime = "nodejs";

// GET ?file=<name> — serve a queued raw receipt for preview in the inbox.
export async function GET(req: NextRequest) {
  const file = req.nextUrl.searchParams.get("file");
  if (!file) return new NextResponse("missing file", { status: 400 });
  const p = path.join(RAW_DIR, path.basename(file));
  if (!fs.existsSync(p)) return new NextResponse("not found", { status: 404 });
  const buf = fs.readFileSync(p);
  const ext = file.includes(".") ? file.split(".").pop()! : "";
  return new NextResponse(new Uint8Array(buf), {
    headers: { "Content-Type": mediaTypeForExt(ext), "Cache-Control": "no-store" },
  });
}
