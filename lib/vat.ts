// VAT report (ALV / arvonlisäveroilmoitus) computed from the ledger.
//
// Totals are taken from the VAT accounts (authoritative):
//   input/deductible VAT  -> debit on 1763 Arvonlisäverosaamiset
//   output VAT on sales   -> credit on 2939 Arvonlisäverovelka / 2922 Maksettava alv
// Net = output - input  (positive = maksettava/att betala, negative = palautettava/återbäring).
// Output VAT is also broken down per rate from the sales (3xxx) lines that carry a vat_rate.

import { getDb } from "./db";

const INPUT_VAT_ACCOUNTS = [1763];
const OUTPUT_VAT_ACCOUNTS = [2922, 2939];

export interface VatRateRow {
  rate: number;
  base: number; // veron peruste — net sales at this rate
  vat: number; // tax
}

export interface VatReport {
  from: string | null;
  to: string | null;
  outputVat: number; // suoritettava vero
  inputVat: number; // vähennettävä vero
  net: number; // maksettava (+) / palautettava (-)
  byRate: VatRateRow[];
  voucherCount: number;
}

export function computeVatReport(from?: string | null, to?: string | null): VatReport {
  const db = getDb();
  let where = "1=1";
  const params: string[] = [];
  if (from) {
    where += " AND t.date >= ?";
    params.push(from);
  }
  if (to) {
    where += " AND t.date <= ?";
    params.push(to);
  }

  const rows = db
    .prepare(
      `SELECT e.account AS account, e.debit AS debit, e.credit AS credit, e.vat_rate AS vat_rate, t.id AS vid
       FROM voucher_entries e JOIN vouchers t ON t.id = e.voucher_id
       WHERE ${where}`,
    )
    .all(...params) as Array<{
    account: number;
    debit: number;
    credit: number;
    vat_rate: number | null;
    vid: number;
  }>;

  let inputVat = 0;
  let outputVat = 0;
  const rateMap = new Map<number, { base: number; vat: number }>();
  const vouchers = new Set<number>();

  for (const r of rows) {
    vouchers.add(r.vid);
    if (INPUT_VAT_ACCOUNTS.includes(r.account)) inputVat += (r.debit || 0) - (r.credit || 0);
    if (OUTPUT_VAT_ACCOUNTS.includes(r.account)) outputVat += (r.credit || 0) - (r.debit || 0);

    // Sales lines (income 3xxx) carrying a VAT rate -> base + derived vat per rate.
    if (r.account >= 3000 && r.account < 4000 && r.vat_rate) {
      const base = (r.credit || 0) - (r.debit || 0);
      if (Math.abs(base) < 0.005) continue;
      const e = rateMap.get(r.vat_rate) || { base: 0, vat: 0 };
      e.base += base;
      e.vat += base * (r.vat_rate / 100);
      rateMap.set(r.vat_rate, e);
    }
  }

  const round = (n: number) => Math.round(n * 100) / 100;
  inputVat = round(inputVat);
  outputVat = round(outputVat);

  const byRate: VatRateRow[] = [...rateMap.entries()]
    .map(([rate, v]) => ({ rate, base: round(v.base), vat: round(v.vat) }))
    .sort((a, b) => b.rate - a.rate);

  return {
    from: from || null,
    to: to || null,
    outputVat,
    inputVat,
    net: round(outputVat - inputVat),
    byRate,
    voucherCount: vouchers.size,
  };
}
