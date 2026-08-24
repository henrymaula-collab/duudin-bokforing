"use client";

// Arkiv — the complete archive in one place: every voucher with its attached
// receipt images, every invoice with status, and the backup controls.

import { useEffect, useState } from "react";
import Link from "next/link";
import { PageHeader, Card, Stat } from "@/components/ui";
import { eur } from "@/lib/format";

interface ArchiveDocument {
  file: string;
  original: string | null;
  description: string | null;
  kind: string | null;
}

interface ArchiveVoucher {
  id: number;
  date: string;
  counterparty: string | null;
  description: string | null;
  total_gross: number;
  invoice: { id: number; number: number; role: "sale" | "payment" } | null;
  documents: ArchiveDocument[];
}

type InvoiceStatus = "draft" | "sent" | "paid";

interface ArchiveInvoice {
  id: number;
  number: number;
  date: string;
  due_date: string;
  customer_name: string;
  gross: number;
  status: InvoiceStatus;
}

interface ArchiveData {
  vouchers: ArchiveVoucher[];
  invoices: ArchiveInvoice[];
  images: number;
  pending: { vouchers: number; payments: number };
  backup: { configured: boolean; supabase: boolean; neon: boolean; lastRun: string | null };
}

interface BackupSummary {
  uploadedImages: number;
  skippedImages: number;
  dbUploaded: boolean;
  weeklySnapshot: boolean;
  dbSnapshotCount: number;
  // The Neon leg runs independently of Supabase — null when it is not configured.
  neon: {
    configured: boolean;
    dbUploaded: boolean;
    uploadedImages: number;
    dbSnapshotCount: number;
    mirroredTables: number;
    mirroredRows: number;
  } | null;
  errors: string[];
}

// Same badge styling as /fakturor so status reads identically everywhere.
const STATUS_LABELS: Record<InvoiceStatus, string> = {
  draft: "Utkast",
  sent: "Skickad",
  paid: "Betald",
};
const STATUS_CLS: Record<InvoiceStatus, string> = {
  draft: "bg-surface-muted text-content-tertiary",
  sent: "bg-[#EFF4FE] text-[#276EF1]",
  paid: "bg-[#EAF6ED] text-[#0E8345]",
};

const isPdf = (name: string) => name.toLowerCase().endsWith(".pdf");

export default function ArkivPage() {
  const [data, setData] = useState<ArchiveData | null>(null);
  const [backingUp, setBackingUp] = useState(false);
  const [backupMsg, setBackupMsg] = useState<string | null>(null);

  function load() {
    fetch("/api/archive")
      .then((r) => r.json())
      .then((d) => setData(d))
      .catch(() => {});
  }

  useEffect(() => {
    load();
  }, []);

  async function backupNow() {
    setBackingUp(true);
    setBackupMsg(null);
    try {
      const r = await fetch("/api/backup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ force: true }),
      });
      const d = (await r.json()) as { ran?: boolean; reason?: string; summary?: BackupSummary };
      if (!d?.ran || !d.summary) {
        setBackupMsg(
          d?.reason === "not-configured"
            ? "Backup är inte konfigurerad — sätt SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY och/eller NEON_DATABASE_URL_UNPOOLED i .env.local."
            : "Kunde inte köra säkerhetskopieringen.",
        );
      } else {
        const s = d.summary;
        const parts = [
          `Supabase: ${s.uploadedImages} ny${s.uploadedImages === 1 ? "" : "a"} bild${s.uploadedImages === 1 ? "" : "er"}, ${
            s.dbUploaded ? "databasen uppladdad" : "databasen kunde INTE laddas upp"
          }, ${s.dbSnapshotCount} veckokopi${s.dbSnapshotCount === 1 ? "a" : "or"}`,
        ];
        // Only mention Neon when it is actually a target, so a Supabase-only
        // install reads exactly as it did before.
        if (s.neon?.configured) {
          parts.push(
            `Neon: ${s.neon.uploadedImages} ny${s.neon.uploadedImages === 1 ? "" : "a"} bild${
              s.neon.uploadedImages === 1 ? "" : "er"
            }, ${s.neon.dbUploaded ? "databasen uppladdad" : "databasen kunde INTE laddas upp"}, ${
              s.neon.dbSnapshotCount
            } veckokopi${s.neon.dbSnapshotCount === 1 ? "a" : "or"}, ${s.neon.mirroredRows} rader speglade`,
          );
        }
        setBackupMsg(`Klart — ${parts.join(" · ")}.${s.errors.length ? ` ${s.errors.length} fel (se serverloggen).` : ""}`);
        load(); // refresh "Senaste backup" in the header
      }
    } catch {
      setBackupMsg("Något gick fel vid säkerhetskopieringen.");
    } finally {
      setBackingUp(false);
    }
  }

  const backup = data?.backup;
  // Name the targets that are actually live, so the card never claims a copy
  // that is not being written. The local mirror always runs alongside them.
  const backupTargets = [
    ...(backup?.supabase ? ["Supabase"] : []),
    ...(backup?.neon ? ["Neon"] : []),
    "lokal spegel",
  ].join(" + ");
  const lastRunLabel = backup?.lastRun ? backup.lastRun.slice(0, 10) : "Aldrig";

  return (
    <div>
      <PageHeader
        title="Arkiv"
        description="Alla verifikat, fakturor och underlag på ett ställe — plus säkerhetskopiering."
        action={
          <button
            type="button"
            onClick={backupNow}
            disabled={backingUp || !backup?.configured}
            title={backup?.configured === false ? "Sätt SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY i .env.local" : undefined}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-content px-4 py-2 text-sm font-medium text-surface transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {backingUp ? (
              <>
                <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-surface/40 border-t-surface" />
                Säkerhetskopierar…
              </>
            ) : (
              "Säkerhetskopiera nu"
            )}
          </button>
        }
      />

      {backupMsg ? (
        <Card className="mb-6 px-4 py-3">
          <p className="text-sm text-content-secondary">{backupMsg}</p>
        </Card>
      ) : null}

      {/* Summary header */}
      <div className="mb-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat
          label="Verifikat"
          value={String(data?.vouchers.length ?? 0)}
          sub={data?.pending.vouchers ? `${data.pending.vouchers} i granskningskö` : undefined}
        />
        <Stat
          label="Fakturor"
          value={String(data?.invoices.length ?? 0)}
          sub={data?.pending.payments ? `${data.pending.payments} betalning(ar) att granska` : undefined}
        />
        <Stat label="Bilder" value={String(data?.images ?? 0)} sub="kvittobilder i data/receipts" />
        <Stat
          label="Senaste backup"
          value={lastRunLabel}
          sub={backup ? (backup.configured ? backupTargets : "Ej konfigurerad") : undefined}
        />
      </div>

      {/* Vouchers with attached images */}
      <h3 className="mb-3 text-[15px] font-semibold text-content">Verifikat</h3>
      <Card className="mb-8">
        {!data || data.vouchers.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-content-tertiary">Inga verifikat ännu.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border">
                  <th className="px-5 py-2.5 text-left text-xs font-medium text-content-secondary w-24">Datum</th>
                  <th className="px-2 py-2.5 text-left text-xs font-medium text-content-secondary">Motpart</th>
                  <th className="hidden px-2 py-2.5 text-left text-xs font-medium text-content-secondary md:table-cell">
                    Beskrivning
                  </th>
                  <th className="px-2 py-2.5 text-right text-xs font-medium text-content-secondary w-28">Belopp</th>
                  <th className="px-5 py-2.5 text-left text-xs font-medium text-content-secondary w-40">Underlag</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {data.vouchers.map((v) => (
                  <tr key={v.id} className="hover:bg-surface-muted transition-colors">
                    <td className="tnum px-5 py-2.5 text-xs text-content-tertiary tabular-nums">{v.date}</td>
                    <td className="px-2 py-2.5 font-medium text-content">{v.counterparty ?? "—"}</td>
                    <td className="hidden max-w-[320px] truncate px-2 py-2.5 text-content-secondary md:table-cell">
                      {v.description ?? ""}
                    </td>
                    <td className="tnum px-2 py-2.5 text-right font-semibold text-content">{eur(v.total_gross)}</td>
                    <td className="px-5 py-2.5">
                      {v.documents.length === 0 ? (
                        v.invoice ? (
                          // Invoice-born voucher: the invoice document IS the underlag.
                          <Link
                            href={`/fakturor/${v.invoice.id}`}
                            title={v.invoice.role === "sale" ? "Försäljningsverifikat — fakturan är underlaget" : "Betalning av fakturan"}
                            className="inline-flex w-fit items-center rounded-full bg-surface-muted px-2.5 py-0.5 text-xs font-medium text-content-secondary hover:text-content transition-colors"
                          >
                            Faktura #{v.invoice.number}
                          </Link>
                        ) : (
                          <span className="text-xs text-content-tertiary">—</span>
                        )
                      ) : (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {v.documents.map((doc, i) => {
                            const url = `/api/receipt-image?file=${encodeURIComponent(doc.file)}`;
                            const label = doc.description || doc.original || doc.file;
                            return (
                              <a
                                key={i}
                                href={url}
                                target="_blank"
                                rel="noopener noreferrer"
                                title={label}
                                className="block"
                              >
                                {isPdf(doc.file) ? (
                                  <span className="inline-flex h-11 w-11 items-center justify-center rounded-md border border-border bg-surface-muted text-[10px] font-semibold text-content-tertiary hover:opacity-80 transition-opacity">
                                    PDF
                                  </span>
                                ) : (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <img
                                    src={url}
                                    alt={label}
                                    loading="lazy"
                                    className="h-11 w-11 rounded-md border border-border object-cover hover:opacity-80 transition-opacity"
                                  />
                                )}
                              </a>
                            );
                          })}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Invoices with status badges */}
      <h3 className="mb-3 text-[15px] font-semibold text-content">Fakturor</h3>
      <Card>
        {!data || data.invoices.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-content-tertiary">Inga fakturor ännu.</p>
        ) : (
          <ul className="divide-y divide-border">
            {data.invoices.map((inv) => (
              <li key={inv.id}>
                <Link
                  href={`/fakturor/${inv.id}`}
                  className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-5 py-3 hover:bg-surface-muted transition-colors"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="tnum text-sm font-semibold text-content">#{inv.number}</span>
                    <span className="tnum text-xs text-content-tertiary tabular-nums">{inv.date}</span>
                    <span className="truncate text-sm text-content">{inv.customer_name}</span>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <span className="tnum text-sm font-semibold text-content">{eur(inv.gross)}</span>
                    <span
                      className={`inline-flex w-fit items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_CLS[inv.status]}`}
                    >
                      {STATUS_LABELS[inv.status]}
                    </span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
