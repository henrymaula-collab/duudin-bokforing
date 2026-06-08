import { NextRequest, NextResponse } from "next/server";
import path from "node:path";
import fs from "node:fs";
import { RECEIPTS_DIR } from "@/lib/db";

export const runtime = "nodejs";

// Serve a stored receipt image from data/receipts/ (outside the web root).
// GET /api/receipt-image?file=<filename>
export async function GET(req: NextRequest) {
  const file = req.nextUrl.searchParams.get("file") || "";
  // Path-traversal guard: only a bare filename is allowed.
  if (!file || /[\\/]/.test(file) || file.includes("..")) {
    return NextResponse.json({ error: "Ogiltigt filnamn." }, { status: 400 });
  }
  const full = path.join(RECEIPTS_DIR, file);
  if (!fs.existsSync(full)) {
    return NextResponse.json({ error: "Hittades inte." }, { status: 404 });
  }
  const buf = fs.readFileSync(full);
  const ext = file.split(".").pop()?.toLowerCase();
  const type =
    ext === "png" ? "image/png" : ext === "pdf" ? "application/pdf" : ext === "webp" ? "image/webp" : "image/jpeg";
  return new NextResponse(new Uint8Array(buf), {
    headers: { "Content-Type": type, "Cache-Control": "private, max-age=3600" },
  });
}
