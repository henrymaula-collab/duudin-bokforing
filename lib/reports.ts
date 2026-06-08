// Financial reports computed from the double-entry ledger (voucher_entries).
//
// Sign convention: raw = SUM(debit) - SUM(credit) per account.
//   asset / expense are debit-normal  -> natural amount =  raw
//   liability / equity / income are credit-normal -> natural amount = -raw
//
// Income statement (tuloslaskelma): each income/expense account contributes
//   (-raw) toward the result, so the result is simply -Σraw over those accounts.
// Balance sheet (tase): assets = Σraw(asset); liabilities+equity = -Σraw(liab,equity)
//   plus the period result (tilikauden tulos) folded into equity. They must balance.

import { getDb, getAccounts } from "./db";
import type { Reports, ReportGroup } from "./types";

export function computeReports(): Reports {
  const db = getDb();
  const accounts = getAccounts();
  const rows = db
    .prepare("SELECT account, SUM(debit) AS d, SUM(credit) AS c FROM voucher_entries GROUP BY account")
    .all() as Array<{ account: number; d: number; c: number }>;

  const raw = new Map<number, number>();
  for (const r of rows) raw.set(r.account, (r.d || 0) - (r.c || 0));

  // Build groups (in chart order) for the given account kinds, applying `sign`.
  function build(kinds: string[], sign: (raw: number) => number) {
    const groups: ReportGroup[] = [];
    const index = new Map<string, ReportGroup>();
    let total = 0;
    for (const a of accounts) {
      if (!kinds.includes(a.kind)) continue;
      const r = raw.get(a.number) ?? 0;
      if (Math.abs(r) < 0.005) continue; // skip untouched accounts
      const amount = Math.round(sign(r) * 100) / 100;
      let g = index.get(a.group);
      if (!g) {
        g = { group: a.group, lines: [], total: 0 };
        index.set(a.group, g);
        groups.push(g);
      }
      g.lines.push({ account: a.number, name: a.name, nameSv: a.nameSv, amount });
      g.total = Math.round((g.total + amount) * 100) / 100;
      total = Math.round((total + amount) * 100) / 100;
    }
    return { groups, total };
  }

  const incomeExpense = build(["income", "expense"], (r) => -r); // contribution to result
  const result = incomeExpense.total;

  const assets = build(["asset"], (r) => r);
  const liabEq = build(["liability", "equity"], (r) => -r);
  const liabilitiesEquityTotal = Math.round((liabEq.total + result) * 100) / 100;

  return {
    incomeStatement: { groups: incomeExpense.groups, result },
    balanceSheet: {
      assets: assets.groups,
      assetsTotal: assets.total,
      liabilitiesEquity: liabEq.groups,
      liabilitiesEquityTotal,
      result,
      balanced: Math.abs(assets.total - liabilitiesEquityTotal) < 0.01,
    },
    hasData: rows.length > 0,
  };
}
