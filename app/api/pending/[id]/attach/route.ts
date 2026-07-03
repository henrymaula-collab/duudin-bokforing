import { NextResponse } from "next/server";
import path from "node:path";
import fs from "node:fs";
import {
  getPending,
  addPendingDocument,
  readRawFile,
  moveRawToProcessed,
  getRawCaption,
  deleteRawCaption,
} from "@/lib/inbox";
import { RECEIPTS_DIR } from "@/lib/db";

export const runtime = "nodejs";

// POST — attach one more document to a queued proposal (same bookkeeping event,
// e.g. the card-payment confirmation for an already-queued invoice).
// Accepts multipart/form-data { file, description? } OR JSON { rawName, description? }
// (rawName = a file waiting in the hög; it is consumed — copied to data/receipts/
// and moved out of the hög so it is never processed as a separate event).
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const pending = getPending(Number(id));
    if (!pending) return NextResponse.json({ error: "Hittades inte." }, { status: 404 });

    fs.mkdirSync(RECEIPTS_DIR, { recursive: true });
    let buf: Buffer;
    let originalName: string;
    let description: string | null = null;

    const contentType = req.headers.get("content-type") ?? "";
    if (contentType.includes("application/json")) {
      const body = (await req.json()) as { rawName?: string; description?: string };
      if (!body.rawName) return NextResponse.json({ error: "rawName saknas." }, { status: 400 });
      const rawName = path.basename(body.rawName);
      buf = readRawFile(rawName);
      originalName = rawName;
      // Carry the Telegram caption along as this document's description.
      description = (body.description ?? "").trim() || getRawCaption(rawName);
    } else {
      const form = await req.formData();
      const file = form.get("file");
      if (!(file instanceof File)) return NextResponse.json({ error: "Ingen fil mottagen." }, { status: 400 });
      buf = Buffer.from(await file.arrayBuffer());
      originalName = file.name;
      description = String(form.get("description") ?? "").trim() || null;
    }

    const rawExt = originalName.includes(".") ? originalName.split(".").pop()! : "bin";
    const ext = rawExt.toLowerCase().replace(/[^a-z0-9]/g, "") || "bin";
    const stored = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    fs.writeFileSync(path.join(RECEIPTS_DIR, stored), buf);

    const updated = addPendingDocument(Number(id), {
      stored_filename: stored,
      original_filename: originalName,
      description,
    });

    // A consumed hög file must not be booked again as its own event.
    if (contentType.includes("application/json")) {
      moveRawToProcessed(originalName);
      deleteRawCaption(originalName);
    }

    return NextResponse.json({ ok: true, pending: updated });
  } catch (err) {
    console.error("[pending attach]", err);
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}
