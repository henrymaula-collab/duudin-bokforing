"use client";

import { useEffect, useState } from "react";
import type { Account } from "@/lib/types";
import { PageHeader, Card } from "@/components/ui";

export default function KontoplanPage() {
  const [accounts, setAccounts] = useState<Account[]>([]);

  useEffect(() => {
    fetch("/api/accounts")
      .then((r) => r.json())
      .then((d) => setAccounts(d.accounts ?? []));
  }, []);

  // Group by `group` field, preserving order of first appearance.
  const groups: { label: string; accounts: Account[] }[] = [];
  const seen = new Map<string, Account[]>();
  for (const acc of accounts) {
    if (!seen.has(acc.group)) {
      const list: Account[] = [];
      seen.set(acc.group, list);
      groups.push({ label: acc.group, accounts: list });
    }
    seen.get(acc.group)!.push(acc);
  }

  return (
    <div>
      <PageHeader
        title="Kontoplan"
        description={`${accounts.length} konton · bantad Liikekirjuri-plan`}
      />

      <Card>
        {accounts.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-content-tertiary">
            Inga konton laddade ännu.
          </p>
        ) : (
          <div className="divide-y divide-border">
            {groups.map((group) => (
              <div key={group.label}>
                {/* Group heading */}
                <div className="px-5 py-2 bg-surface-muted">
                  <span className="text-xs font-semibold uppercase tracking-wide text-content-tertiary">
                    {group.label}
                  </span>
                </div>
                {/* Account rows */}
                <ul className="divide-y divide-border">
                  {group.accounts.map((acc) => (
                    <li
                      key={acc.number}
                      className="flex items-center justify-between gap-4 px-5 py-2.5"
                    >
                      <div className="flex items-baseline gap-3 min-w-0">
                        <span className="tnum shrink-0 text-sm text-content-tertiary">{acc.number}</span>
                        <span className="text-sm text-content">{acc.name}</span>
                        <span className="hidden truncate text-sm text-content-tertiary sm:inline">
                          · {acc.nameSv}
                        </span>
                      </div>
                      {acc.vatDefault != null ? (
                        <span className="tnum shrink-0 text-xs text-content-tertiary">
                          alv {acc.vatDefault}%
                        </span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
