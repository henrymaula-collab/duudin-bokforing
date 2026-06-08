import { NextRequest, NextResponse } from "next/server";
import path from "node:path";
import fs from "node:fs";
import { getSettings, saveSettings } from "@/lib/db";

export const runtime = "nodejs";

const DATA_DIR = path.join(process.cwd(), "data");

const ALLOWED_EXTS: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  svg: "image/svg+xml",
};

// GET /api/logo — stream the stored logo file, or 404 if none.
export async function GET() {
  const logoPath = getSettings().logo_path ?? "";
  if (!logoPath) {
    return NextResponse.json({ error: "Ingen logga sparad." }, { status: 404 });
  }
  // Path-traversal guard.
  if (/[\\/]/.test(logoPath) || logoPath.includes("..")) {
    return NextResponse.json({ error: "Ogiltigt filnamn." }, { status: 400 });
  }
  const full = path.join(DATA_DIR, logoPath);
  if (!fs.existsSync(full)) {
    return NextResponse.json({ error: "Loggan hittades inte." }, { status: 404 });
  }
  const buf = fs.readFileSync(full);
  const ext = logoPath.split(".").pop()?.toLowerCase() ?? "";
  const contentType = ALLOWED_EXTS[ext] ?? "application/octet-stream";
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      "Content-Type": contentType,
      "Cache-Control": "private, no-cache",
    },
  });
}

// POST /api/logo — multipart FormData, field "file". Saves as logo.<ext>.
export async function POST(req: NextRequest) {
  try {
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Ingen fil mottagen." }, { status: 400 });
    }

    // Derive extension from the file name; fall back to MIME type.
    const rawExt =
      file.name.includes(".")
        ? file.name.split(".").pop()!.toLowerCase().replace(/[^a-z0-9]/g, "")
        : (file.type.split("/")[1] ?? "").replace(/[^a-z0-9]/g, "");

    if (!rawExt || !(rawExt in ALLOWED_EXTS)) {
      return NextResponse.json(
        { error: "Ogiltigt bildformat. Tillåtna format: PNG, JPG, WEBP, SVG." },
        { status: 400 },
      );
    }

    const logoFilename = `logo.${rawExt}`;

    // Ensure data dir exists and write the file.
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const buf = Buffer.from(await file.arrayBuffer());
    fs.writeFileSync(path.join(DATA_DIR, logoFilename), buf);

    saveSettings({ logo_path: logoFilename });

    return NextResponse.json({ ok: true, logo_path: logoFilename });
  } catch (err) {
    console.error("[logo] POST", err);
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}

// DELETE /api/logo — clears the stored logo.
export async function DELETE() {
  try {
    const current = getSettings().logo_path ?? "";
    if (current && !/[\\/]/.test(current) && !current.includes("..")) {
      const full = path.join(DATA_DIR, current);
      if (fs.existsSync(full)) {
        fs.unlinkSync(full);
      }
    }
    saveSettings({ logo_path: "" });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[logo] DELETE", err);
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}
