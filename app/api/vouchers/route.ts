import { NextRequest, NextResponse } from "next/server";
import { getVouchers, insertVoucher } from "@/lib/db";
import type { VoucherProposal } from "@/lib/types";

export const runtime = "nodejs";

export async function GET() {
  return NextResponse.json({ vouchers: getVouchers() });
}

// POST an approved proposal -> persist as a voucher, return its id.
export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { proposal: VoucherProposal; filename?: string; receiptFile?: string };
    if (!body?.proposal) {
      return NextResponse.json({ error: "Inget verifikat i förfrågan." }, { status: 400 });
    }
    const id = insertVoucher(body.proposal, body.filename, body.receiptFile);
    return NextResponse.json({ id });
  } catch (err) {
    console.error("[vouchers] ", err);
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}
