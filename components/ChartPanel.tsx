"use client";

import { useMemo, useState } from "react";
import type { Account } from "@/lib/types";

export default function ChartPanel({ accounts }: { accounts: Account[] }) {
  const [open, setOpen] = useState(false);
  const groups = useMemo(() => {
    const m = new Map<string, Account[]>();
    for (const a of accounts) {
      const g = m.get(a.group) ?? [];
      g.push(a);
      m.set(a.group, g);
    }
    return [...m.entries()];
  }, [accounts]);

  return (
    <div className="rounded-xl border border-border bg-surface shadow-sm">
      <button onClick={() => setOpen((o) => !o)} className="flex w-full items-center justify-between px-5 py-3 text-left">
        <span className="text-sm font-semibold text-content">Kontoplan</span>
        <span className="text-xs text-content-tertiary">{accounts.length} konton · {open ? "dölj" : "visa"}</span>
      </button>
      {open ? (
        <div className="space-y-4 border-t border-border px-5 py-4">
          {groups.map(([group, accs]) => (
            <div key={group}>
              <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-content-tertiary">{group}</h3>
              <ul className="space-y-0.5">
                {accs.map((a) => (
                  <li key={a.number} className="flex justify-between gap-3 text-sm">
                    <span className="text-content-secondary">
                      <span className="tnum text-content-tertiary">{a.number}</span> {a.name}
                      <span className="text-content-tertiary"> · {a.nameSv}</span>
                    </span>
                    {a.vatDefault != null ? (
                      <span className="shrink-0 text-xs text-content-tertiary">alv {a.vatDefault}%</span>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
