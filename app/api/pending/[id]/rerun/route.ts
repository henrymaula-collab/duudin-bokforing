import { NextResponse } from "next/server";
import path from "node:path";
import fs from "node:fs";
import { getPending, updatePendingProposal, mediaTypeForExt } from "@/lib/inbox";
import { analyzeDocument, type DocInput } from "@/lib/anthropic";
import { RECEIPTS_DIR } from "@/lib/db";

export const runtime = "nodejs";
export const maxDuration = 60;

// POST — re-run the AI on a queued proposal with extra owner context.
// Body: { context?: string }. ALL attached documents are sent in one call, together
// with the accumulated owner context (Telegram captions + earlier re-run input).
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const pending = getPending(Number(id));
    if (!pending) return NextResponse.json({ error: "Hittades inte." }, { status: 404 });

    const body = (await req.json().catch(() => ({}))) as { context?: string };
    const newContext = (body.context ?? "").trim();

    // Combine every piece of owner context we have, deduped, newest last.
    const parts = [
      ...pending.documents.map((d) => (d.description ?? "").trim()),
      (pending.user_context ?? "").trim(),
      newContext,
    ].filter(Boolean);
    const combined = [...new Set(parts)].join("\n") || null;

    const docs: DocInput[] = pending.documents
      .map((d) => path.basename(d.stored_filename))
      .filter((name) => fs.existsSync(path.join(RECEIPTS_DIR, name)))
      .map((name) => ({
        base64: fs.readFileSync(path.join(RECEIPTS_DIR, name)).toString("base64"),
        mediaType: mediaTypeForExt(name.split(".").pop() ?? ""),
      }));
    if (docs.length === 0) {
      return NextResponse.json({ error: "Inga sparade dokument att analysera." }, { status: 400 });
    }

    const analysis = await analyzeDocument(docs, combined ?? undefined);
    if (analysis.kind === "payment") {
      return NextResponse.json(
        { error: "AI:n tolkar detta som en betalningsbekräftelse för en av våra utgående fakturor — förkasta detta kort och släpp bilden i \"Bokför nu\" istället." },
        { status: 422 },
      );
    }

    updatePendingProposal(Number(id), analysis.voucher, combined);
    return NextResponse.json({ ok: true, pending: getPending(Number(id)) });
  } catch (err) {
    console.error("[pending rerun]", err);
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}
