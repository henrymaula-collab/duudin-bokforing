"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { eur } from "@/lib/format";
import type { Invoice, InvoiceTotals, VatBreakdown } from "@/lib/invoices";

// ---------------------------------------------------------------------------
// Types returned by the detail API
// ---------------------------------------------------------------------------

interface Settings {
  company_name?: string;
  business_id?: string;
  iban?: string;
  bic?: string;
  address?: string;
}

type InvoiceDetail = Invoice & {
  totals: InvoiceTotals;
  vatBreakdown: VatBreakdown[];
};

// ---------------------------------------------------------------------------
// Status labels
// ---------------------------------------------------------------------------

const STATUS_LABELS: Record<Invoice["status"], string> = {
  draft: "Utkast",
  sent: "Skickad",
  paid: "Betald",
};

const STATUS_CLS: Record<Invoice["status"], string> = {
  draft: "bg-gray-100 text-gray-500",
  sent: "bg-[#EFF4FE] text-[#276EF1]",
  paid: "bg-[#EAF6ED] text-[#0E8345]",
};

// ---------------------------------------------------------------------------
// Page component
// ---------------------------------------------------------------------------

export default function InvoiceDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const [invoice, setInvoice] = useState<InvoiceDetail | null>(null);
  const [settings, setSettings] = useState<Settings>({});
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    // Resolve dynamic params (Next 15 async params)
    let cancelled = false;
    params.then(({ id }) => {
      if (cancelled) return;
      Promise.all([
        fetch(`/api/invoices/${id}`).then((r) => {
          if (r.status === 404) { setNotFound(true); return null; }
          return r.json();
        }),
        fetch("/api/settings").then((r) => r.json()),
      ]).then(([invData, settingsData]) => {
        if (cancelled) return;
        if (invData) setInvoice(invData.invoice);
        setSettings(settingsData?.settings ?? {});
        setLoading(false);
      });
    });
    return () => { cancelled = true; };
  }, [params]);

  if (loading) {
    return (
      <div className="flex h-[60vh] items-center justify-center text-sm text-content-tertiary">
        Laddar faktura…
      </div>
    );
  }

  if (notFound || !invoice) {
    return (
      <div className="flex h-[60vh] flex-col items-center justify-center gap-2 text-center">
        <p className="text-lg font-semibold text-content">Fakturan hittades inte</p>
        <Link href="/fakturor" className="text-sm text-[#276EF1] hover:underline">
          ← Tillbaka till fakturor
        </Link>
      </div>
    );
  }

  return (
    <>
      {/* Print CSS — hides app chrome, prints only the invoice */}
      <style>{`
        @media print {
          body * { visibility: hidden !important; }
          #invoice, #invoice * { visibility: visible !important; }
          #invoice { position: absolute; inset: 0; margin: 0; padding: 24px; }
          .no-print { display: none !important; }
        }
      `}</style>

      {/* Toolbar — hidden in print */}
      <div className="no-print mb-6 flex items-center justify-between gap-4">
        <Link
          href="/fakturor"
          className="text-sm font-medium text-content-secondary hover:text-content"
        >
          ← Fakturor
        </Link>
        <div className="flex items-center gap-3">
          <span
            className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_CLS[invoice.status]}`}
          >
            {STATUS_LABELS[invoice.status]}
          </span>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-4 py-2 text-sm font-medium text-content transition hover:bg-gray-50"
          >
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round"
                d="M6 9V2h12v7M6 18H4a2 2 0 01-2-2v-5a2 2 0 012-2h16a2 2 0 012 2v5a2 2 0 01-2 2h-2M6 14h12v8H6v-8z" />
            </svg>
            Skriv ut / PDF
          </button>
        </div>
      </div>

      {/* A4 invoice — this is the printable area */}
      <div
        id="invoice"
        className="mx-auto max-w-3xl rounded-lg border border-gray-100 bg-white p-10 shadow-sm"
      >
        {/* ---- Header ---- */}
        <div className="flex items-start justify-between gap-8">
          {/* Sender */}
          <div>
            <p className="text-lg font-bold text-content">
              {settings.company_name || "—"}
            </p>
            {settings.business_id && (
              <p className="mt-0.5 text-sm text-content-secondary">
                FO-nummer: {settings.business_id}
              </p>
            )}
            {settings.address && (
              <p className="mt-0.5 whitespace-pre-line text-sm text-content-secondary">
                {settings.address}
              </p>
            )}
          </div>

          {/* Invoice meta */}
          <div className="text-right">
            <h1 className="text-2xl font-bold tracking-tight text-content">FAKTURA</h1>
            <p className="mt-1 tnum text-sm text-content-secondary">
              Fakturanummer: <span className="font-semibold text-content">#{invoice.number}</span>
            </p>
            <p className="tnum text-sm text-content-secondary">
              Fakturadatum: <span className="font-semibold text-content">{invoice.date}</span>
            </p>
            <p className="tnum text-sm text-content-secondary">
              Förfallodag: <span className="font-semibold text-[#DE1135]">{invoice.due_date}</span>
            </p>
          </div>
        </div>

        {/* ---- Recipient ---- */}
        <div className="mt-8 rounded-lg bg-gray-50 p-4">
          <p className="text-[10px] font-semibold uppercase tracking-widest text-gray-400">Faktureras till</p>
          <p className="mt-1 font-semibold text-content">{invoice.customer_name}</p>
          {invoice.customer_business_id && (
            <p className="text-sm text-content-secondary">FO-nummer: {invoice.customer_business_id}</p>
          )}
          {invoice.customer_address && (
            <p className="mt-0.5 whitespace-pre-line text-sm text-content-secondary">
              {invoice.customer_address}
            </p>
          )}
        </div>

        {/* ---- Line items ---- */}
        <div className="mt-8">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b-2 border-gray-100">
                <th className="pb-2 text-left text-xs font-semibold uppercase tracking-wide text-gray-400">
                  Beskrivning
                </th>
                <th className="w-16 pb-2 text-right text-xs font-semibold uppercase tracking-wide text-gray-400">
                  Antal
                </th>
                <th className="w-28 pb-2 text-right text-xs font-semibold uppercase tracking-wide text-gray-400">
                  À-pris
                </th>
                <th className="w-20 pb-2 text-right text-xs font-semibold uppercase tracking-wide text-gray-400">
                  Moms
                </th>
                <th className="w-28 pb-2 text-right text-xs font-semibold uppercase tracking-wide text-gray-400">
                  Belopp
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {invoice.lines.map((line, i) => {
                const lineNet = line.quantity * line.unit_price;
                const lineGross = lineNet * (1 + line.vat_rate / 100);
                return (
                  <tr key={i}>
                    <td className="py-2.5 text-content">{line.description}</td>
                    <td className="tnum py-2.5 text-right text-content">{line.quantity}</td>
                    <td className="tnum py-2.5 text-right text-content">{eur(line.unit_price)}</td>
                    <td className="tnum py-2.5 text-right text-content-secondary">{line.vat_rate} %</td>
                    <td className="tnum py-2.5 text-right font-medium text-content">{eur(lineGross)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* ---- VAT breakdown + totals ---- */}
        <div className="mt-6 flex flex-col items-end gap-4">
          {/* VAT breakdown by rate */}
          {invoice.vatBreakdown.filter((v) => v.rate > 0).length > 0 && (
            <div className="w-72">
              <p className="mb-1 text-[10px] font-semibold uppercase tracking-widest text-gray-400">
                Momsspecifikation
              </p>
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-gray-100">
                    <th className="pb-1 text-left font-medium text-content-secondary">Momssats</th>
                    <th className="pb-1 text-right font-medium text-content-secondary">Netto</th>
                    <th className="pb-1 text-right font-medium text-content-secondary">Moms</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {invoice.vatBreakdown.map((vb) => (
                    <tr key={vb.rate}>
                      <td className="py-1 text-content-secondary">{vb.rate} %</td>
                      <td className="tnum py-1 text-right text-content">{eur(vb.net)}</td>
                      <td className="tnum py-1 text-right text-content">{eur(vb.vat)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Totals summary */}
          <div className="w-72 space-y-1 text-sm">
            <div className="flex justify-between text-content-secondary">
              <span>Netto</span>
              <span className="tnum">{eur(invoice.totals.net)}</span>
            </div>
            <div className="flex justify-between text-content-secondary">
              <span>Moms</span>
              <span className="tnum">{eur(invoice.totals.vat)}</span>
            </div>
            <div className="flex justify-between rounded-lg border-t-2 border-black pt-2 text-base font-bold text-content">
              <span>Att betala</span>
              <span className="tnum">{eur(invoice.totals.gross)}</span>
            </div>
          </div>
        </div>

        {/* ---- Payment details ---- */}
        <div className="mt-10 border-t border-gray-100 pt-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-widest text-gray-400">
                Viitenumero (referensnummer)
              </p>
              <p className="tnum mt-1 font-semibold tracking-wider text-content">
                {invoice.viitenumero}
              </p>
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-widest text-gray-400">
                Förfallodag
              </p>
              <p className="tnum mt-1 font-semibold text-content">{invoice.due_date}</p>
            </div>
            {settings.iban && (
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-widest text-gray-400">
                  IBAN
                </p>
                <p className="tnum mt-1 font-semibold tracking-wider text-content">
                  {settings.iban}
                </p>
              </div>
            )}
            {settings.bic && (
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-widest text-gray-400">
                  BIC
                </p>
                <p className="tnum mt-1 font-semibold text-content">{settings.bic}</p>
              </div>
            )}
          </div>
        </div>

        {/* ---- Notes ---- */}
        {invoice.notes && (
          <div className="mt-6 rounded-lg bg-gray-50 p-4 text-sm text-content-secondary">
            <span className="font-medium text-content">Noteringar: </span>
            {invoice.notes}
          </div>
        )}
      </div>
    </>
  );
}
