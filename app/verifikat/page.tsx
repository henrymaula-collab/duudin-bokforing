"use client";

import { useEffect, useState } from "react";
import type { SavedVoucher } from "@/lib/types";
import { PageHeader, Card } from "@/components/ui";
import { eur, PAYMENT_LABELS } from "@/lib/format";

export default function VerifikatPage() {
  const [vouchers, setVouchers] = useState<SavedVoucher[]>([]);
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  const [deletingId, setDeletingId] = useState<number | null>(null);

  function loadVouchers() {
    fetch("/api/vouchers")
      .then((r) => r.json())
      .then((d) => setVouchers(d.vouchers ?? []));
  }

  useEffect(() => {
    loadVouchers();
  }, []);

  function toggleRow(id: number) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  return (
    <div>
      <PageHeader
        title="Verifikat (tositteet)"
        description={`${vouchers.length} bokförda verifikat`}
      />

      <Card>
        {vouchers.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-content-tertiary">
            Inga verifikat ännu.
          </p>
        ) : (
          <ul className="divide-y divide-border">
            {vouchers.map((v) => {
              const isOpen = expanded.has(v.id);
              return (
                <li key={v.id}>
                  {/* Summary row */}
                  <button
                    type="button"
                    onClick={() => toggleRow(v.id)}
                    className="flex w-full cursor-pointer items-center justify-between gap-4 px-5 py-3 text-left hover:bg-surface-muted transition-colors"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-3">
                        <span className="tnum text-xs text-content-tertiary tabular-nums">
                          {v.date}
                        </span>
                        <span className="truncate text-sm font-medium text-content">
                          {v.counterparty}
                        </span>
                        <span className="hidden truncate text-xs text-content-tertiary sm:block max-w-[240px]">
                          {v.description}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-content-tertiary sm:hidden truncate">
                        {v.description}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-3">
                      <span className="hidden text-xs text-content-tertiary sm:block">
                        {PAYMENT_LABELS[v.payment_method] ?? v.payment_method}
                      </span>
                      <span className="tnum text-sm font-semibold text-content">
                        {eur(v.total_gross)}
                      </span>
                      <svg
                        className={`h-4 w-4 text-content-tertiary transition-transform ${isOpen ? "rotate-180" : ""}`}
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth={2}
                      >
                        <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                      </svg>
                    </div>
                  </button>

                  {/* Expanded detail */}
                  {isOpen && (
                    <div className="border-t border-border bg-surface-muted px-5 py-4 space-y-4">
                      {/* Double-entry table */}
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                          <thead>
                            <tr className="border-b border-border">
                              <th className="pb-2 text-left text-xs font-medium text-content-secondary w-16">
                                Konto
                              </th>
                              <th className="pb-2 text-left text-xs font-medium text-content-secondary">
                                Kontonamn
                              </th>
                              <th className="pb-2 text-right text-xs font-medium text-content-secondary w-28">
                                Debet
                              </th>
                              <th className="pb-2 text-right text-xs font-medium text-content-secondary w-28">
                                Kredit
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border">
                            {v.entries.map((e, i) => (
                              <tr key={i}>
                                <td className="py-1.5 text-xs text-content-tertiary tnum">{e.account}</td>
                                <td className="py-1.5 text-sm text-content">{e.account_name}</td>
                                <td className="tnum py-1.5 text-right text-sm text-content">
                                  {e.debit > 0 ? eur(e.debit) : ""}
                                </td>
                                <td className="tnum py-1.5 text-right text-sm text-content">
                                  {e.credit > 0 ? eur(e.credit) : ""}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      {/* Attached documents — one event can have several (faktura + betalningsbevis) */}
                      {(v.documents?.length ?? 0) > 0 || v.receipt_path ? (
                        <div>
                          <p className="mb-1.5 text-xs font-medium text-content-secondary">
                            {(v.documents?.length ?? 0) > 1 ? `Dokument · ${v.documents!.length}` : "Kvitto"}
                          </p>
                          <div className="flex flex-wrap gap-3">
                            {(v.documents?.length
                              ? v.documents
                              : [{ id: 0, stored_filename: v.receipt_path!, description: null }]
                            ).map((doc) => (
                              <div key={doc.id} className="w-[120px]">
                                <a
                                  href={`/api/receipt-image?file=${encodeURIComponent(doc.stored_filename)}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                >
                                  <img
                                    src={`/api/receipt-image?file=${encodeURIComponent(doc.stored_filename)}`}
                                    alt="Kvittobild"
                                    className="w-[120px] rounded-lg border border-border hover:opacity-80 transition-opacity"
                                  />
                                </a>
                                {doc.description ? (
                                  <p className="mt-1 line-clamp-2 text-[10px] leading-tight text-content-tertiary" title={doc.description}>
                                    {doc.description}
                                  </p>
                                ) : null}
                              </div>
                            ))}
                          </div>
                        </div>
                      ) : null}

                      {/* Notes */}
                      {v.notes ? (
                        <p className="text-xs text-content-tertiary">
                          <span className="font-medium">Not:</span> {v.notes}
                        </p>
                      ) : null}

                      {/* Delete action */}
                      <div className="flex justify-end pt-1">
                        <button
                          type="button"
                          disabled={deletingId === v.id}
                          onClick={(e) => {
                            e.stopPropagation();
                            const confirmed = window.confirm(
                              `Radera verifikat #${v.id}? Detta tar bort bokföringen. Om verifikatet hör till en faktura återställs fakturans status.`
                            );
                            if (!confirmed) return;
                            setDeletingId(v.id);
                            fetch(`/api/vouchers/${v.id}`, { method: "DELETE" })
                              .then(async (r) => {
                                const body = await r.json().catch(() => ({}));
                                if (!r.ok) throw new Error((body as { error?: string }).error ?? "Fel vid radering");
                                setExpanded((prev) => {
                                  const next = new Set(prev);
                                  next.delete(v.id);
                                  return next;
                                });
                                loadVouchers();
                              })
                              .catch((err: unknown) => {
                                alert(err instanceof Error ? err.message : "Fel vid radering");
                              })
                              .finally(() => setDeletingId(null));
                          }}
                          className="rounded px-3 py-1.5 text-xs font-medium text-[#DE1135] transition-colors hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {deletingId === v.id ? "Raderar…" : "Radera verifikat"}
                        </button>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
