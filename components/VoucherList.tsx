"use client";

import { useState } from "react";
import type { SavedVoucher } from "@/lib/types";
import { eur, PAYMENT_LABELS } from "@/lib/format";

export default function VoucherList({ vouchers }: { vouchers: SavedVoucher[] }) {
  if (vouchers.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-stone-200 bg-white p-6 text-center text-sm text-stone-400">
        Inga verifikat ännu. Släpp ditt första kvitto.
      </div>
    );
  }
  return (
    <div className="divide-y divide-stone-100 overflow-hidden rounded-xl border border-stone-200 bg-white shadow-sm">
      {vouchers.map((v) => (
        <Row key={v.id} v={v} />
      ))}
    </div>
  );
}

function Row({ v }: { v: SavedVoucher }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="px-4 py-3">
      <button onClick={() => setOpen((o) => !o)} className="flex w-full items-center justify-between gap-3 text-left">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-stone-800">{v.counterparty}</p>
          <p className="truncate text-xs text-stone-500">
            {v.date} · {v.description}
          </p>
        </div>
        <div className="text-right">
          <p className="tnum text-sm font-semibold text-stone-900">{eur(v.total_gross)}</p>
          <p className="text-[11px] text-stone-400">{PAYMENT_LABELS[v.payment_method]}</p>
        </div>
      </button>
      {open ? (
        <table className="tnum mt-3 w-full text-xs">
          <thead className="text-stone-400">
            <tr>
              <th className="text-left font-medium">Konto</th>
              <th className="text-right font-medium">Debet</th>
              <th className="text-right font-medium">Kredit</th>
            </tr>
          </thead>
          <tbody>
            {v.entries.map((e, i) => (
              <tr key={i} className="text-stone-600">
                <td className="py-0.5 pr-2">
                  <span className="text-stone-400">{e.account}</span> {e.account_name}
                </td>
                <td className="py-0.5 text-right">{e.debit ? eur(e.debit) : ""}</td>
                <td className="py-0.5 text-right">{e.credit ? eur(e.credit) : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
    </div>
  );
}
