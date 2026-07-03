"use client";

import { useEffect, useMemo, useState } from "react";
import type { Account, VoucherEntry, VoucherProposal } from "@/lib/types";
import { eur, PAYMENT_LABELS } from "@/lib/format";

export default function VoucherProposalCard({
  proposal,
  previewUrl,
  previewUrls,
  priorContext,
  accounts,
  onApprove,
  onDiscard,
  onRerun,
  attachSlot,
}: {
  proposal: VoucherProposal;
  previewUrl: string | null;
  previewUrls?: string[]; // several attached documents (falls back to previewUrl)
  priorContext?: string | null; // owner context already fed to the AI (captions + earlier re-runs)
  accounts: Account[];
  onApprove: (p: VoucherProposal) => void | Promise<void>;
  onDiscard: () => void;
  onRerun?: (context: string) => void | Promise<void>; // re-run the AI with extra owner context
  attachSlot?: React.ReactNode; // e.g. "attach one more image" controls
}) {
  const [draft, setDraft] = useState<VoucherProposal>(proposal);
  const [saving, setSaving] = useState(false);
  const [context, setContext] = useState("");
  const [rerunning, setRerunning] = useState(false);

  // A re-run replaces the proposal from outside — sync the editable draft to it.
  useEffect(() => {
    setDraft(proposal);
  }, [proposal]);

  const images = (previewUrls && previewUrls.length > 0 ? previewUrls : previewUrl ? [previewUrl] : []).filter(Boolean);

  const totals = useMemo(() => {
    const debit = draft.entries.reduce((s, e) => s + (Number(e.debit) || 0), 0);
    const credit = draft.entries.reduce((s, e) => s + (Number(e.credit) || 0), 0);
    return { debit, credit, balanced: Math.abs(debit - credit) < 0.005 };
  }, [draft.entries]);

  function patchEntry(i: number, patch: Partial<VoucherEntry>) {
    setDraft((d) => ({ ...d, entries: d.entries.map((e, j) => (j === i ? { ...e, ...patch } : e)) }));
  }
  function setAccount(i: number, number: number) {
    const acc = accounts.find((a) => a.number === number);
    patchEntry(i, { account: number, account_name: acc ? acc.name : "" });
  }
  function addRow() {
    setDraft((d) => ({ ...d, entries: [...d.entries, { account: accounts[0]?.number ?? 0, account_name: accounts[0]?.name ?? "", debit: 0, credit: 0 }] }));
  }
  function removeRow(i: number) {
    setDraft((d) => ({ ...d, entries: d.entries.filter((_, j) => j !== i) }));
  }

  const confPct = Math.round((draft.confidence ?? 0) * 100);

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-surface shadow-sm">
      <div className="flex items-center justify-between border-b border-border-subtle px-5 py-3">
        <h2 className="text-sm font-semibold text-content">Konteringsförslag</h2>
        <span
          className={`rounded-full px-2 py-0.5 text-xs font-medium ${
            confPct >= 80 ? "bg-emerald-50 text-emerald-700" : confPct >= 50 ? "bg-amber-50 text-amber-700" : "bg-red-50 text-red-700"
          }`}
        >
          {confPct}% säkerhet
        </span>
      </div>

      <div className="grid gap-5 p-5 lg:grid-cols-[minmax(0,260px)_minmax(0,1fr)]">
        {/* Receipt preview — one event can have several documents (faktura + betalningsbevis) */}
        <div className="order-2 space-y-2 lg:order-1">
          {images.length > 0 ? (
            images.map((url, i) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={url}
                src={url}
                alt={images.length > 1 ? `Dokument ${i + 1}` : "Kvitto"}
                className={`${images.length > 1 ? "max-h-[280px]" : "max-h-[420px]"} w-full rounded-lg border border-border object-contain`}
              />
            ))
          ) : (
            <div className="flex h-32 items-center justify-center rounded-lg border border-border bg-surface-muted text-xs text-content-tertiary">
              PDF — ingen förhandsvisning
            </div>
          )}
          {attachSlot}
        </div>

        {/* Editable voucher */}
        <div className="order-1 space-y-4 lg:order-2">
          <div className="grid grid-cols-2 gap-3 text-sm">
            <Field label="Datum">
              <input className={inputCls} value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} />
            </Field>
            <Field label="Betalsätt">
              <select
                className={inputCls}
                value={draft.payment_method}
                onChange={(e) => setDraft({ ...draft, payment_method: e.target.value as VoucherProposal["payment_method"] })}
              >
                {Object.entries(PAYMENT_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </Field>
            <Field label="Motpart">
              <input className={inputCls} value={draft.counterparty} onChange={(e) => setDraft({ ...draft, counterparty: e.target.value })} />
            </Field>
            <Field label="Belopp (brutto)">
              <input className={inputCls} value={draft.total_gross} onChange={(e) => setDraft({ ...draft, total_gross: Number(e.target.value) })} />
            </Field>
            <div className="col-span-2">
              <Field label="Beskrivning">
                <input className={inputCls} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} />
              </Field>
            </div>
          </div>

          {/* Entries */}
          <div className="overflow-hidden rounded-lg border border-border">
            <table className="w-full text-sm">
              <thead className="bg-surface-muted text-xs text-content-tertiary">
                <tr>
                  <th className="px-2 py-1.5 text-left font-medium">Konto</th>
                  <th className="px-2 py-1.5 text-right font-medium">Debet</th>
                  <th className="px-2 py-1.5 text-right font-medium">Kredit</th>
                  <th className="w-8" />
                </tr>
              </thead>
              <tbody>
                {draft.entries.map((e, i) => (
                  <tr key={i} className="border-t border-border-subtle">
                    <td className="px-2 py-1.5">
                      <select className="w-full rounded border border-border bg-surface px-1.5 py-1 text-xs" value={e.account} onChange={(ev) => setAccount(i, Number(ev.target.value))}>
                        {accounts.map((a) => (
                          <option key={a.number} value={a.number}>{a.number} · {a.name}</option>
                        ))}
                      </select>
                    </td>
                    <td className="px-2 py-1.5 text-right">
                      <input className="tnum w-24 rounded border border-border px-1.5 py-1 text-right text-xs" value={e.debit || ""} onChange={(ev) => patchEntry(i, { debit: Number(ev.target.value) || 0 })} />
                    </td>
                    <td className="px-2 py-1.5 text-right">
                      <input className="tnum w-24 rounded border border-border px-1.5 py-1 text-right text-xs" value={e.credit || ""} onChange={(ev) => patchEntry(i, { credit: Number(ev.target.value) || 0 })} />
                    </td>
                    <td className="px-1 text-center">
                      <button onClick={() => removeRow(i)} className="text-content-tertiary hover:text-red-600" title="Ta bort rad">×</button>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-border bg-surface-muted text-xs font-medium">
                  <td className="px-2 py-1.5">
                    <button onClick={addRow} className="text-content-tertiary hover:text-content">+ rad</button>
                  </td>
                  <td className="tnum px-2 py-1.5 text-right">{eur(totals.debit)}</td>
                  <td className="tnum px-2 py-1.5 text-right">{eur(totals.credit)}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>

          {/* Balance + notes */}
          <div className="flex items-center justify-between text-xs">
            {totals.balanced ? (
              <span className="font-medium text-emerald-700">● Balanserat (debet = kredit)</span>
            ) : (
              <span className="font-medium text-red-600">● Obalans: {eur(Math.abs(totals.debit - totals.credit))}</span>
            )}
          </div>
          {draft.notes ? (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
              <span className="font-semibold">Claudes anteckning: </span>
              {draft.notes}
            </p>
          ) : null}

          {/* Owner context → re-run: when the AI got it wrong, explain and let it try again */}
          {onRerun ? (
            <div className="space-y-1.5 rounded-lg border border-border-subtle bg-surface-muted p-3">
              {priorContext ? (
                <p className="text-xs text-content-tertiary">
                  <span className="font-semibold">Tidigare kontext: </span>
                  {priorContext}
                </p>
              ) : null}
              <textarea
                className="w-full resize-y rounded border border-border bg-surface px-2 py-1.5 text-sm focus:border-content focus:outline-none"
                rows={2}
                placeholder="Mer kontext till AI:n — t.ex. 'betalat med företagskortet ****8312, momsen framgår av fakturan'"
                value={context}
                onChange={(e) => setContext(e.target.value)}
              />
              <button
                disabled={rerunning || (!context.trim() && !priorContext)}
                onClick={async () => {
                  setRerunning(true);
                  try {
                    await onRerun(context.trim());
                    setContext("");
                  } finally {
                    setRerunning(false);
                  }
                }}
                className="rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-content transition hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-40"
              >
                {rerunning ? "Kör om…" : "↻ Kör om med AI"}
              </button>
            </div>
          ) : null}

          <div className="flex gap-2 pt-1">
            <button
              disabled={!totals.balanced || saving}
              onClick={async () => {
                setSaving(true);
                await onApprove(draft);
                setSaving(false);
              }}
              className="rounded-lg bg-content px-4 py-2 text-sm font-medium text-surface transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {saving ? "Bokför…" : "Godkänn & bokför"}
            </button>
            <button onClick={onDiscard} className="rounded-lg border border-border px-4 py-2 text-sm font-medium text-content-secondary hover:bg-surface-muted">
              Förkasta
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

const inputCls = "w-full rounded border border-border bg-surface px-2 py-1.5 text-sm focus:border-content focus:outline-none";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-content-tertiary">{label}</span>
      {children}
    </label>
  );
}
