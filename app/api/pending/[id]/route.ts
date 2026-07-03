import { NextResponse } from "next/server";
import { getPending, deletePending } from "@/lib/inbox";
import { insertVoucher } from "@/lib/db";
import type { VoucherProposal } from "@/lib/types";

export const runtime = "nodejs";

// POST — approve a queued proposal (optionally edited) and book it. Body: { proposal? }.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const pending = getPending(Number(id));
    if (!pending) return NextResponse.json({ error: "Hittades inte." }, { status: 404 });
    const body = (await req.json().catch(() => ({}))) as { proposal?: VoucherProposal };
    const proposal = body.proposal ?? pending.proposal;
    // All attached documents (invoice + payment screenshot + …) follow the voucher.
    const voucherId = insertVoucher(
      proposal,
      pending.raw_filename,
      pending.receipt_file ?? undefined,
      pending.documents.map((d) => ({
        stored_filename: d.stored_filename,
        original_filename: d.original_filename ?? null,
        description: d.description ?? null,
        kind: "receipt",
      })),
    );
    deletePending(Number(id));
    return NextResponse.json({ ok: true, voucherId });
  } catch (err) {
    console.error("[pending POST]", err);
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}

// DELETE — reject (discard) a queued proposal.
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  deletePending(Number(id));
  return NextResponse.json({ ok: true });
}
