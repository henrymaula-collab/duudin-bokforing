"use client";

import { useCallback, useEffect, useState } from "react";
import type { ReactNode } from "react";
import type { VatReport } from "@/lib/vat";
import { PageHeader, Card, Stat } from "@/components/ui";
import { eur } from "@/lib/format";

const inputCls =
  "rounded-lg border-2 border-border-subtle bg-surface-muted px-3 py-2 text-sm focus:border-black focus:bg-surface focus:outline-none";

export default function MomsPage() {
  const [data, setData] = useState<VatReport | null>(null);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [vatPeriod, setVatPeriod] = useState("");

  const load = useCallback(async () => {
    const qs = new URLSearchParams();
    if (from) qs.set("from", from);
    if (to) qs.set("to", to);
    const r = await fetch(`/api/vat?${qs.toString()}`);
    setData(await r.json());
  }, [from, to]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    fetch("/api/settings")
      .then((r) => r.json())
      .then((d) => setVatPeriod(d.settings?.vat_period || ""));
  }, []);

  const periodLabel =
    vatPeriod === "month" ? "Månad" : vatPeriod === "quarter" ? "Kvartal" : vatPeriod === "year" ? "År" : "—";

  return (
    <div>
      <PageHeader title="Moms (ALV)" description="Momsdeklaration — utgående minus ingående moms för perioden." />

      <Card className="mb-5 flex flex-wrap items-end gap-3 p-4">
        <Field label="Från">
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={inputCls} />
        </Field>
        <Field label="Till">
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={inputCls} />
        </Field>
        <span className="ml-auto text-xs text-content-tertiary">
          Momsperiod (inställning): <span className="font-medium text-content">{periodLabel}</span>
        </span>
      </Card>

      {!data ? (
        <Card className="px-5 py-10 text-center text-sm text-content-tertiary">Beräknar…</Card>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <Stat label="Utgående moms" value={eur(data.outputVat)} sub="suoritettava vero · försäljning" />
            <Stat label="Ingående moms" value={eur(data.inputVat)} sub="vähennettävä vero · inköp" />
            <NetStat net={data.net} />
          </div>

          <Card className="mt-6">
            <div className="border-b border-border px-5 py-3">
              <h3 className="text-sm font-semibold text-content">Veroilmoitus · Deklarationsunderlag</h3>
            </div>
            <div className="divide-y divide-border">
              {data.byRate.length > 0 ? (
                data.byRate.map((r) => (
                  <Row
                    key={r.rate}
                    label={`Vero kotimaan myynnistä ${r.rate} %`}
                    sub={`Peruste ${eur(r.base)}`}
                    value={eur(r.vat)}
                  />
                ))
              ) : (
                <Row label="Vero kotimaan myynnistä" sub="Ingen försäljning i perioden" value={eur(0)} />
              )}
              <Row label="Verokauden vähennettävä vero" sub="Avdragsgill moms på inköp" value={eur(-data.inputVat)} />
              <div className="flex items-center justify-between px-5 py-4">
                <span className="text-sm font-semibold text-content">
                  {data.net >= 0 ? "Maksettava vero · Att betala" : "Palautukseen oikeuttava vero · Återbäring"}
                </span>
                <span className={`tnum text-base font-semibold ${data.net > 0 ? "text-content" : "text-positive"}`}>
                  {eur(Math.abs(data.net))}
                </span>
              </div>
            </div>
            <p className="border-t border-border px-5 py-3 text-xs text-content-tertiary">
              {data.voucherCount} verifikat ingår. Lämnas in via OmaVero — den här vyn är underlaget.
            </p>
          </Card>
        </>
      )}
    </div>
  );
}

function NetStat({ net }: { net: number }) {
  const refund = net < 0;
  return (
    <Card className="p-5">
      <p className="text-xs font-medium uppercase tracking-wide text-content-tertiary">{refund ? "Återbäring" : "Att betala"}</p>
      <p className={`tnum mt-1.5 text-2xl font-semibold tracking-tight ${refund ? "text-positive" : "text-content"}`}>
        {eur(Math.abs(net))}
      </p>
      <p className="mt-0.5 text-xs text-content-tertiary">{refund ? "palautukseen oikeuttava vero" : "maksettava vero"}</p>
    </Card>
  );
}

function Row({ label, sub, value }: { label: string; sub?: string; value: string }) {
  return (
    <div className="flex items-center justify-between px-5 py-2.5">
      <div>
        <p className="text-sm text-content">{label}</p>
        {sub ? <p className="text-xs text-content-tertiary">{sub}</p> : null}
      </div>
      <span className="tnum text-sm text-content">{value}</span>
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-content-secondary">{label}</span>
      {children}
    </label>
  );
}
