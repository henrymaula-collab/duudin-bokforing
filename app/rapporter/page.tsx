"use client";

import { useEffect, useState } from "react";
import type { Reports, ReportGroup } from "@/lib/types";
import { PageHeader, Card } from "@/components/ui";
import { eur } from "@/lib/format";

type Tab = "resultat" | "balans";

export default function RapporterPage() {
  const [data, setData] = useState<Reports | null>(null);
  const [tab, setTab] = useState<Tab>("resultat");

  useEffect(() => {
    fetch("/api/reports")
      .then((r) => r.json())
      .then(setData);
  }, []);

  return (
    <div>
      <PageHeader title="Rapporter" description="Resultat- och balansräkning, beräknad ur alla bokförda verifikat." />

      {/* Tabs (Base style: active = black text + 3px black underline) */}
      <div className="mb-5 flex gap-6 border-b border-border">
        {(
          [
            ["resultat", "Resultaträkning"],
            ["balans", "Balansräkning"],
          ] as Array<[Tab, string]>
        ).map(([key, label]) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`-mb-px border-b-[3px] px-1 pb-2.5 text-sm font-medium transition ${
              tab === key ? "border-black text-content" : "border-transparent text-content-tertiary hover:text-content"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {!data ? (
        <Card className="px-5 py-10 text-center text-sm text-content-tertiary">Beräknar…</Card>
      ) : !data.hasData ? (
        <Card className="px-5 py-10 text-center text-sm text-content-tertiary">
          Inga bokförda verifikat ännu — rapporterna fylls i takt med att du bokför.
        </Card>
      ) : tab === "resultat" ? (
        <IncomeStatement data={data} />
      ) : (
        <BalanceSheet data={data} />
      )}
    </div>
  );
}

function GroupBlock({ group }: { group: ReportGroup }) {
  return (
    <div className="border-b border-border-subtle last:border-0">
      <div className="flex items-center justify-between px-5 pb-1 pt-4">
        <h4 className="text-[11px] font-semibold uppercase tracking-wide text-content-tertiary">{group.group}</h4>
        <span className="tnum text-xs font-semibold text-content-secondary">{eur(group.total)}</span>
      </div>
      <ul>
        {group.lines.map((l) => (
          <li key={l.account} className="flex items-center justify-between px-5 py-1.5 text-sm">
            <span className="text-content-secondary">
              <span className="tnum text-content-tertiary">{l.account}</span> {l.name}
            </span>
            <span className="tnum text-content">{eur(l.amount)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function IncomeStatement({ data }: { data: Reports }) {
  const { groups, result } = data.incomeStatement;
  return (
    <Card>
      {groups.map((g) => (
        <GroupBlock key={g.group} group={g} />
      ))}
      <div className="flex items-center justify-between border-t-2 border-border px-5 py-4">
        <span className="text-sm font-semibold text-content">Tilikauden tulos · Räkenskapsperiodens resultat</span>
        <span className={`tnum text-base font-semibold ${result >= 0 ? "text-positive" : "text-negative"}`}>
          {eur(result)}
        </span>
      </div>
    </Card>
  );
}

function BalanceSheet({ data }: { data: Reports }) {
  const b = data.balanceSheet;
  return (
    <div className="space-y-5">
      <div className="grid gap-5 lg:grid-cols-2">
        {/* Vastaavaa */}
        <Card>
          <div className="border-b border-border px-5 py-3">
            <h3 className="text-sm font-semibold text-content">Vastaavaa · Aktiva</h3>
          </div>
          {b.assets.map((g) => (
            <GroupBlock key={g.group} group={g} />
          ))}
          <div className="flex items-center justify-between border-t-2 border-border px-5 py-3">
            <span className="text-sm font-semibold text-content">Summa aktiva</span>
            <span className="tnum text-sm font-semibold text-content">{eur(b.assetsTotal)}</span>
          </div>
        </Card>

        {/* Vastattavaa */}
        <Card>
          <div className="border-b border-border px-5 py-3">
            <h3 className="text-sm font-semibold text-content">Vastattavaa · Passiva</h3>
          </div>
          {b.liabilitiesEquity.map((g) => (
            <GroupBlock key={g.group} group={g} />
          ))}
          {/* Period result folded into equity */}
          <div className="border-b border-border-subtle">
            <div className="flex items-center justify-between px-5 py-2.5 text-sm">
              <span className="text-content-secondary">Tilikauden tulos (eget kapital)</span>
              <span className="tnum text-content">{eur(b.result)}</span>
            </div>
          </div>
          <div className="flex items-center justify-between border-t-2 border-border px-5 py-3">
            <span className="text-sm font-semibold text-content">Summa passiva</span>
            <span className="tnum text-sm font-semibold text-content">{eur(b.liabilitiesEquityTotal)}</span>
          </div>
        </Card>
      </div>

      <div className="flex items-center gap-2 text-xs">
        {b.balanced ? (
          <span className="font-medium text-positive">● Balansräkningen balanserar (aktiva = passiva)</span>
        ) : (
          <span className="font-medium text-negative">
            ● Obalans: {eur(Math.abs(b.assetsTotal - b.liabilitiesEquityTotal))} — kontrollera verifikaten
          </span>
        )}
      </div>
    </div>
  );
}
