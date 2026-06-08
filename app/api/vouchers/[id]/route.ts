import { NextResponse } from "next/server";
import { deleteVoucher } from "@/lib/db";

export const runtime = "nodejs";

// DELETE — remove a voucher (tosite). Its entries cascade, and any invoice that
// pointed at it is reverted (sale voucher → invoice back to draft; payment
// voucher → back to sent) so the books stay consistent.
export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    deleteVoucher(Number(id));
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[vouchers/[id] DELETE]", err);
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}
