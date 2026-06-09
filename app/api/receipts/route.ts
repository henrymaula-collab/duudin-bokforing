import { NextRequest, NextResponse } from "next/server";
import path from "node:path";
import fs from "node:fs";
import { analyzeDocument } from "@/lib/anthropic";
import { findOpenInvoiceByReference, computeTotals } from "@/lib/invoices";
import { RECEIPTS_DIR } from "@/lib/db";

export const runtime = "nodejs";
export const maxDuration = 60;

// POST a receipt OR payment-confirmation image/PDF (multipart/form-data, field "file"):
//   1. persist the file locally in data/receipts/
//   2. send it to Claude, which classifies it as a purchase receipt or a payment
// Returns one of:
//   { kind:"voucher",  proposal, filename, receiptFile }
//   { kind:"payment",  payment, matched_invoice_id, reason, filename, receiptFile }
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

    // Save the original image so it stays attached to the voucher / payment.
    fs.mkdirSync(RECEIPTS_DIR, { recursive: true });
    const rawExt = file.name.includes(".") ? file.name.split(".").pop()! : mediaType.split("/")[1] || "bin";
    const ext = rawExt.toLowerCase().replace(/[^a-z0-9]/g, "") || "bin";
    const receiptFile = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    fs.writeFileSync(path.join(RECEIPTS_DIR, receiptFile), buf);

    const analysis = await analyzeDocument(base64, mediaType);

    if (analysis.kind === "payment") {
      const p = analysis.payment;
      const match = findOpenInvoiceByReference(p.reference);
      let reason: "match" | "amount-mismatch" | "no-match" = "no-match";
      if (match) {
        const gross = Math.round(computeTotals(match.lines).gross * 100) / 100;
        reason = Math.abs(gross - p.amount) <= 0.01 ? "match" : "amount-mismatch";
      }
      return NextResponse.json({
        kind: "payment",
        payment: p,
        matched_invoice_id: match?.id ?? null,
        reason,
        filename: file.name,
        receiptFile,
      });
    }

    return NextResponse.json({ kind: "voucher", proposal: analysis.voucher, filename: file.name, receiptFile });
  } catch (err) {
    console.error("[receipts] ", err);
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}
