import { NextRequest, NextResponse } from "next/server";
import { saveRawFile, listRawFiles, removeRawFile } from "@/lib/inbox";

export const runtime = "nodejs";

// GET — list the receipts waiting in the inbox ("högen").
export async function GET() {
  return NextResponse.json({ files: listRawFiles() });
}

// POST — drop a receipt into the inbox deterministically (NO AI). Field "file".
export async function POST(req: NextRequest) {
  try {
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Ingen fil mottagen." }, { status: 400 });
    }
    const buf = Buffer.from(await file.arrayBuffer());
    const name = saveRawFile(file.name, buf);
    return NextResponse.json({ ok: true, name });
  } catch (err) {
    console.error("[raw POST]", err);
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}

// DELETE ?file=<name> — discard a queued receipt without booking it.
export async function DELETE(req: NextRequest) {
  const file = req.nextUrl.searchParams.get("file");
  if (!file) return NextResponse.json({ error: "file saknas" }, { status: 400 });
  removeRawFile(file);
  return NextResponse.json({ ok: true });
}
