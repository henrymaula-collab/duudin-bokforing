// Finnish bank payment barcode (virtuaaliviivakoodi) + payment QR (EPC/SEPA "BCD").
// Pure, deterministic string builders — no DOM, no deps. Rendering (Code 128C
// barcode + QR image) happens in client components that consume these strings.
//
// Spec + verified test vectors: docs/research/bank-barcode-qr.md
// (Finanssiala ry "Bank Bar Code Guide v5.3" + "QR code in Credit Transfer Forms".)
// A valid virtuaaliviivakoodi is ALWAYS exactly 54 digits.

/** EUR (float) → integer cents, rounded. */
export function toCents(eur: number): number {
  return Math.round((eur ?? 0) * 100);
}

/** Strip spaces, uppercase. */
function normalizeIban(iban: string): string {
  return (iban ?? "").replace(/\s+/g, "").toUpperCase();
}

/** "YYYY-MM-DD" → "YYMMDD". Returns "000000" for empty/invalid (= "no due date"). */
function toYYMMDD(iso: string | null | undefined): string {
  if (!iso) return "000000";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso.trim());
  if (!m) return "000000";
  return m[1].slice(2) + m[2] + m[3];
}

export interface BarcodeInput {
  iban: string; // FI IBAN (spaces ok)
  reference: string; // domestic viitenumero (digits) OR RF creditor reference ("RF..")
  cents: number; // amount in integer cents (0 / >99999999 cents → amount field blanked)
  due?: string | null; // "YYYY-MM-DD" or null
}

/**
 * Build the 54-digit virtuaaliviivakoodi.
 *  - Reference starting with "RF" → version 5 (RF, 23-digit field, no reserve).
 *  - Otherwise → version 4 (domestic viite, 20-digit field, "000" reserve).
 * Returns null if the IBAN is not a usable 16-digit FI account or an RF reference
 * contains letters in its body (barcode is numeric-only).
 */
export function virtuaaliviivakoodi({ iban, reference, cents, due }: BarcodeInput): string | null {
  const acct = normalizeIban(iban);
  if (!acct.startsWith("FI")) return null;
  const account = acct.slice(2); // keep the 2 national check digits → 16 digits
  if (!/^\d{16}$/.test(account)) return null;

  const payable = cents > 0 && cents <= 99_999_999 ? cents : 0;
  const euros = String(Math.floor(payable / 100)).padStart(6, "0");
  const centsF = String(payable % 100).padStart(2, "0");
  const dueF = toYYMMDD(due);

  const ref = (reference ?? "").replace(/\s+/g, "").toUpperCase();
  let code: string;
  if (ref.startsWith("RF")) {
    const check = ref.slice(2, 4);
    const body = ref.slice(4);
    if (!/^\d{2}$/.test(check) || !/^\d+$/.test(body)) return null; // alphabetic RF body can't be encoded
    const refField = (check + body.padStart(21, "0")).slice(0, 23);
    code = "5" + account + euros + centsF + refField + dueF;
  } else {
    const refField = ref.replace(/\D/g, "").padStart(20, "0").slice(-20);
    code = "4" + account + euros + centsF + "000" + refField + dueF;
  }

  return code.length === 54 && /^\d{54}$/.test(code) ? code : null;
}

export interface PaymentQrInput {
  bic: string;
  name: string; // beneficiary (company) name
  iban: string;
  cents: number;
  reference: string; // domestic viite or RF reference
  due?: string | null; // "YYYY-MM-DD"
}

/**
 * Build the EPC/SEPA "BCD" payment-QR payload (the Finnish "Maksun tiedot" QR).
 * Plain multiline string; the recipient bank app parses it to prefill a transfer.
 * Trailing empty lines are trimmed.
 *
 * Returns null when no BIC is available — verified against Kitsas
 * (kitsas/model/lasku.cpp `QRkooditieto`: `if(bic.isEmpty()) return QByteArray()`).
 * An EPC version-"001" payload requires the BIC; a blank BIC line makes several
 * Finnish bank apps reject the QR, so we emit no QR rather than a broken one.
 * (The barcode + IBAN/viite still print, so the invoice stays payable.)
 */
export function paymentQrPayload({ bic, name, iban, cents, reference, due }: PaymentQrInput): string | null {
  const bicN = (bic ?? "").replace(/\s+/g, "").toUpperCase();
  if (!bicN) return null;

  const amount = cents > 0 ? `EUR${(cents / 100).toFixed(2)}` : "";
  const ref = (reference ?? "").replace(/\s+/g, "").toUpperCase();
  const dueF = due ? `ReqdExctnDt/${due.trim().slice(0, 10)}` : "";

  const lines = [
    "BCD", // service tag
    "001", // version
    "1", // charset 1 = UTF-8
    "SCT", // SEPA credit transfer
    bicN,
    (name ?? "").slice(0, 70),
    normalizeIban(iban),
    amount,
    "", // purpose (AT-44) — empty
    ref, // creditor reference (line 10): domestic viite or RF
    "", // remittance info (line 11) — empty; use line 10 OR 11, not both
    dueF, // beneficiary-to-originator: requested execution (due) date
  ];

  // Trim trailing empty lines so the payload is as short as possible.
  while (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();
  return lines.join("\n");
}
