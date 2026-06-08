import { NextRequest, NextResponse } from "next/server";
import path from "node:path";
import fs from "node:fs";
import { proposeVoucher } from "@/lib/anthropic";
import { RECEIPTS_DIR } from "@/lib/db";

export const runtime = "nodejs";
export const maxDuration = 60;

// POST a receipt image/PDF (multipart/form-data, field "file"):
//   1. persist the file locally in data/receipts/
//   2. send it to Claude -> voucher proposal
// Returns { proposal, filename, receiptFile }.
export async function POST(req: NextRequest) {
  try {
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Ingen fil mottagen." }, { status: 400 });
    }
    const buf = Buffer.from(await file.arrayBuffer());
    const base64 = buf.toString("base64");
    const mediaType = file.type || "image/jpeg";

    // Save the original receipt image so it stays attached to the voucher.
    fs.mkdirSync(RECEIPTS_DIR, { recursive: true });
    const rawExt = file.name.includes(".") ? file.name.split(".").pop()! : mediaType.split("/")[1] || "bin";
    const ext = rawExt.toLowerCase().replace(/[^a-z0-9]/g, "") || "bin";
    const receiptFile = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    fs.writeFileSync(path.join(RECEIPTS_DIR, receiptFile), buf);

    const proposal = await proposeVoucher(base64, mediaType);
    return NextResponse.json({ proposal, filename: file.name, receiptFile });
  } catch (err) {
    console.error("[receipts] ", err);
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}
