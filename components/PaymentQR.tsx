"use client";

// EPC/SEPA "BCD" payment QR ("Maksun tiedot") for the tilisiirto block.
// `payload` is the multiline string from lib/bankbar.ts paymentQrPayload();
// the recipient's bank app scans it to prefill a transfer. ECC level "M",
// rendered as <svg> so it prints crisp inside #invoice.

import { QRCodeSVG } from "qrcode.react";

export default function PaymentQR({
  payload,
  size,
}: {
  payload: string;
  size?: number;
}) {
  if (!payload) return null;
  return <QRCodeSVG value={payload} level="M" size={size ?? 120} marginSize={4} />;
}
