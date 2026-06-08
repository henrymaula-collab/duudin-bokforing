import { NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";
import { proposeVoucher } from "@/lib/anthropic";
import { insertVoucher, RECEIPTS_DIR } from "@/lib/db";
import {
  listRawFiles,
  readRawFile,
  moveRawToProcessed,
  addPending,
  mediaTypeForExt,
  AUTO_BOOK_CONFIDENCE,
} from "@/lib/inbox";

export const runtime = "nodejs";
export const maxDuration = 300; // a batch may run several Claude calls back-to-back

// POST — process every receipt in the inbox: read it with Claude, then
//   confidence >= AUTO_BOOK_CONFIDENCE → book the voucher automatically
//   confidence <  AUTO_BOOK_CONFIDENCE → queue it for manual review
// Either way the raw file is moved to data/processed/ so it is never booked twice.
export async function POST() {
  const files = listRawFiles();
  let booked = 0;
  let queued = 0;
  const errors: { file: string; error: string }[] = [];

  for (const f of files) {
    try {
      const buf = readRawFile(f.name);
      const proposal = await proposeVoucher(buf.toString("base64"), mediaTypeForExt(f.ext));

      // Preserve the original receipt image so it stays attached to the voucher.
      fs.mkdirSync(RECEIPTS_DIR, { recursive: true });
      const receiptFile = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${f.ext || "bin"}`;
      fs.writeFileSync(path.join(RECEIPTS_DIR, receiptFile), buf);

      const confidence = typeof proposal.confidence === "number" ? proposal.confidence : 0;
      if (confidence >= AUTO_BOOK_CONFIDENCE) {
        insertVoucher(proposal, f.name, receiptFile);
        booked++;
      } else {
        addPending({ raw_filename: f.name, receipt_file: receiptFile, confidence, proposal });
        queued++;
      }
      moveRawToProcessed(f.name);
    } catch (e) {
      errors.push({ file: f.name, error: (e as Error).message });
    }
  }

  return NextResponse.json({ processed: files.length, booked, queued, threshold: AUTO_BOOK_CONFIDENCE, errors });
}
