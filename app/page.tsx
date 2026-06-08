"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { SavedVoucher } from "@/lib/types";
import { PageHeader, Card, Stat, PrimaryButton } from "@/components/ui";
import { eur } from "@/lib/format";

export default function OverviewPage() {
  const [vouchers, setVouchers] = useState<SavedVoucher[]>([]);

  useEffect(() => {
    fetch("/api/vouchers")
      .then((r) => r.json())
      .then((d) => setVouchers(d.vouchers ?? []));
  }, []);

  const totalGross = vouchers.reduce((s, v) => s + (v.total_gross || 0), 0);
  const vatDeductible = vouchers.reduce(
    (s, v) => s + v.entries.filter((e) => e.account === 1763).reduce((a, e) => a + (e.debit || 0), 0),
    0,
  );

  return (
    <div>
      <PageHeader
        title="Översikt"
        description="Nyckeltal för innevarande räkenskapsår."
        action={
          <PrimaryButton href="/kvitton">
            <span className="text-base leading-none">+</span> Nytt kvitto
          </PrimaryButton>
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Verifikat" value={String(vouchers.length)} sub="bokförda" />
        <Stat label="Summa inköp" value={eur(totalGross)} sub="brutto, inkl. moms" />
        <Stat label="Avdragsgill moms" value={eur(vatDeductible)} sub="konto 1763" />
      </div>

      <Card className="mt-6">
        <div className="flex items-center justify-between border-b border-gray-100 px-5 py-3">
          <h3 className="text-sm font-semibold text-content">Senaste verifikat</h3>
          <Link href="/verifikat" className="text-xs font-medium text-accent hover:underline">
            Visa alla
          </Link>
        </div>
        {vouchers.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-content-tertiary">
            Inga verifikat ännu.{" "}
            <Link href="/kvitton" className="font-medium text-accent hover:underline">
              Lägg till ditt första kvitto.
            </Link>
          </p>
        ) : (
          <ul className="divide-y divide-gray-100">
            {vouchers.slice(0, 7).map((v) => (
              <li key={v.id} className="flex items-center justify-between px-5 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-content">{v.counterparty}</p>
                  <p className="truncate text-xs text-content-tertiary">
                    {v.date} · {v.description}
                  </p>
                </div>
                <span className="tnum text-sm font-semibold text-content">{eur(v.total_gross)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
