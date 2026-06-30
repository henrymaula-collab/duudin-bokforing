"use client";

import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { eur } from "@/lib/format";
import { invoiceStrings } from "@/lib/invoice-i18n";
import type { InvoiceLang } from "@/lib/invoice-i18n";
import { virtuaaliviivakoodi, paymentQrPayload, toCents } from "@/lib/bankbar";
import VirtualBarcode from "@/components/VirtualBarcode";
import PaymentQR from "@/components/PaymentQR";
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
  home_municipality?: string;
  bank_name?: string;
  email?: string;
  homepage?: string;
  logo_path?: string;
  invoice_show_logo?: string;
  vat_liable?: string;
}

type InvoiceDetail = Invoice & {
  totals: InvoiceTotals;
  vatBreakdown: VatBreakdown[];
};

// ---------------------------------------------------------------------------
// Status labels (app UI — Swedish)
// ---------------------------------------------------------------------------

const STATUS_LABELS: Record<Invoice["status"], string> = {
  draft: "Utkast",
  sent: "Skickad",
  paid: "Betald",
};

const STATUS_CLS: Record<Invoice["status"], string> = {
  draft: "bg-surface-muted text-content-tertiary",
  sent: "bg-[#EFF4FE] text-[#276EF1]",
  paid: "bg-[#EAF6ED] text-[#0E8345]",
};

// ---------------------------------------------------------------------------
// Document formatting helpers
// ---------------------------------------------------------------------------

/** VAT/penalty rate with a comma decimal in fi/sv, dot in en. */
function fmtRate(rate: number, lang: InvoiceLang): string {
  const s = Number.isInteger(rate) ? String(rate) : rate.toFixed(1);
  return lang === "en" ? s : s.replace(".", ",");
}

/** Quantity (määrä) with up to 2 decimals, no forced trailing zeros, localized. */
function fmtQty(qty: number, lang: InvoiceLang): string {
  let s = (Math.round((qty ?? 0) * 100) / 100).toFixed(2).replace(/\.?0+$/, "");
  if (s === "" || s === "-0") s = "0";
  return lang === "en" ? s : s.replace(".", ",");
}

// Automatic VAT note for 0 %-rate lines. A Finnish web agency's 0 % sales are
// almost always EU B2B services under the reverse-charge mechanism, so this is
// the default legal reference. (Pure exports outside the EU = AVL 70 § instead;
// revisit if that case ever appears.)
const REVERSE_CHARGE_NOTE: Record<InvoiceLang, string> = {
  fi: "Käännetty verovelvollisuus (AVL 65 § / arvonlisäverodirektiivi 2006/112/EY art. 44 ja 196). Ostaja tilittää arvonlisäveron.",
  sv: "Omvänd skattskyldighet (MomsL 65 § / mervärdesskattedirektivet 2006/112/EG art. 44 och 196). Köparen redovisar mervärdesskatten.",
  en: "Reverse charge (VAT Directive 2006/112/EC art. 44 and 196). VAT to be accounted for by the recipient.",
};

/** ISO date → dd.mm.yyyy (fi/sv) or yyyy-mm-dd (en). */
function fmtDate(iso: string | null | undefined, lang: InvoiceLang): string {
  if (!iso) return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  return lang === "en" ? `${m[1]}-${m[2]}-${m[3]}` : `${m[3]}.${m[2]}.${m[1]}`;
}

/** ISO date → dd.mm.yyyy — the giro/tilisiirto form is always Finnish-format. */
function fmtDateFi(iso: string | null | undefined): string {
  if (!iso) return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[3]}.${m[2]}.${m[1]}` : iso;
}

/** Group a reference number in blocks of 5 from the right: 1003297 → "10 03297". */
function fmtViite(v: string): string {
  const d = (v ?? "").replace(/\D/g, "");
  const groups: string[] = [];
  for (let i = d.length; i > 0; i -= 5) groups.unshift(d.slice(Math.max(0, i - 5), i));
  return groups.join(" ");
}

// ---------------------------------------------------------------------------
// Page component
// ---------------------------------------------------------------------------

export default function InvoiceDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const router = useRouter();
  const [invoice, setInvoice] = useState<InvoiceDetail | null>(null);
  const [settings, setSettings] = useState<Settings>({});
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [working, setWorking] = useState(false);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [actionErr, setActionErr] = useState<string | null>(null);

  // Book to ledger ("Bokför & skicka") or post the settlement ("Markera betald").
  async function runAction(action: "book" | "pay") {
    if (!invoice) return;
    setWorking(true);
    setActionErr(null);
    setActionMsg(null);
    try {
      const res = await fetch(`/api/invoices/${invoice.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = await res.json();
      if (!res.ok) {
        setActionErr(data.error ?? "Något gick fel.");
        return;
      }
      setInvoice((prev) =>
        prev
          ? {
              ...prev,
              status: action === "book" ? "sent" : "paid",
              voucher_id: action === "book" ? data.voucherId : prev.voucher_id,
            }
          : prev,
      );
      setActionMsg(
        action === "book"
          ? `Bokförd som verifikat #${data.voucherId} — försäljning och utgående moms flödar nu in i Rapporter och Moms.`
          : `Betalning bokförd som verifikat #${data.voucherId} (D 1910 / K 1701).`,
      );
    } catch {
      setActionErr("Nätverksfel — kontrollera att appen körs.");
    } finally {
      setWorking(false);
    }
  }

  // Delete the whole invoice (and any vouchers it created), then go back to the list.
  async function handleDelete() {
    if (!invoice) return;
    const booked = invoice.voucher_id || invoice.payment_voucher_id;
    const msg = booked
      ? `Radera faktura #${invoice.number}? Den är bokförd — verifikat tas också bort ur huvudboken.`
      : `Radera faktura #${invoice.number}?`;
    if (!window.confirm(msg)) return;
    setWorking(true);
    setActionErr(null);
    try {
      const res = await fetch(`/api/invoices/${invoice.id}`, { method: "DELETE" });
      if (!res.ok) {
        const d = await res.json();
        setActionErr(d.error ?? "Kunde inte radera fakturan.");
        return;
      }
      router.push("/fakturor");
    } catch {
      setActionErr("Nätverksfel — kontrollera att appen körs.");
    } finally {
      setWorking(false);
    }
  }

  useEffect(() => {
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

  // Document language + localized strings (recipient's language, not app UI).
  const lang = ((["fi", "sv", "en"] as const).includes(invoice.language as InvoiceLang)
    ? invoice.language
    : "fi") as InvoiceLang;
  const t = invoiceStrings(lang);

  const vatLiable = (settings.vat_liable ?? "true") !== "false";
  const vatNumber =
    vatLiable && settings.business_id ? "FI" + settings.business_id.replace(/-/g, "") : null;

  // Bank-transfer (tilisiirto) inputs.
  const cents = toCents(invoice.totals.gross);
  const code = virtuaaliviivakoodi({
    iban: settings.iban ?? "",
    reference: invoice.viitenumero,
    cents,
    due: invoice.due_date,
  });
  const qr = paymentQrPayload({
    bic: settings.bic ?? "",
    name: settings.company_name ?? "",
    iban: settings.iban ?? "",
    cents,
    reference: invoice.viitenumero,
    due: invoice.due_date,
  });

  const ratedBreakdown = invoice.vatBreakdown.filter((v) => v.net !== 0 || v.vat !== 0);
  const viiteSpaced = fmtViite(invoice.viitenumero);
  const hasZeroRate = invoice.lines.some((l) => l.vat_rate === 0);

  return (
    <>
      {/* Print CSS — hide app chrome, print only the invoice */}
      <style>{`
        @media print {
          /* margin:0 removes the browser's own header/footer (date, page title,
             URL) — there is no page margin for them to render into. The invoice
             gets its own document margins via padding below. */
          @page { margin: 0; }
          body * { visibility: hidden !important; }
          #invoice, #invoice * { visibility: visible !important; }
          #invoice { position: absolute; top: 0; left: 0; right: 0; margin: 0; padding: 14mm 16mm; border: none !important; box-shadow: none !important; border-radius: 0 !important; }
          .no-print { display: none !important; }
        }
      `}</style>

      {/* Toolbar — hidden in print (app UI, Swedish) */}
      <div className="no-print mb-6 flex items-center justify-between gap-4">
        <Link href="/fakturor" className="text-sm font-medium text-content-secondary hover:text-content">
          ← Fakturor
        </Link>
        <div className="flex items-center gap-3">
          <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_CLS[invoice.status]}`}>
            {STATUS_LABELS[invoice.status]}
          </span>

          {invoice.voucher_id && (
            <Link href="/verifikat" className="text-sm font-medium text-[#276EF1] hover:underline">
              Verifikat →
            </Link>
          )}

          {invoice.status === "draft" && (
            <button
              type="button"
              onClick={() => router.push(`/fakturor?edit=${invoice.id}`)}
              className="inline-flex items-center gap-2 rounded-lg border border-border bg-surface px-4 py-2 text-sm font-medium text-content transition hover:bg-surface-muted"
            >
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round"
                  d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
              </svg>
              Redigera
            </button>
          )}
          {invoice.status === "draft" && (
            <button
              type="button"
              onClick={() => runAction("book")}
              disabled={working}
              className="inline-flex items-center gap-2 rounded-lg bg-content px-4 py-2 text-sm font-medium text-surface transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {working ? "Bokför…" : "Bokför & skicka"}
            </button>
          )}
          {invoice.status === "sent" && (
            <button
              type="button"
              onClick={() => runAction("pay")}
              disabled={working}
              className="inline-flex items-center gap-2 rounded-lg bg-content px-4 py-2 text-sm font-medium text-surface transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {working ? "Bokför…" : "Markera betald"}
            </button>
          )}

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-lg border border-border bg-surface px-4 py-2 text-sm font-medium text-content transition hover:bg-surface-muted"
          >
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round"
                d="M6 9V2h12v7M6 18H4a2 2 0 01-2-2v-5a2 2 0 012-2h16a2 2 0 012 2v5a2 2 0 01-2 2h-2M6 14h12v8H6v-8z" />
            </svg>
            Skriv ut / PDF
          </button>

          <button
            type="button"
            onClick={handleDelete}
            disabled={working}
            title="Radera faktura"
            className="inline-flex items-center gap-2 rounded-lg border border-border bg-surface px-3 py-2 text-sm font-medium text-[#DE1135] transition hover:bg-[#FDEAEC] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round"
                d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
            </svg>
            Radera
          </button>
        </div>
      </div>

      {/* Action feedback — hidden in print */}
      {actionMsg && (
        <div className="no-print mb-6 rounded-lg border border-[#CFE8D8] bg-[#EAF6ED] px-4 py-3 text-sm text-[#0E8345]">
          {actionMsg}
        </div>
      )}
      {actionErr && (
        <div className="no-print mb-6 rounded-lg border border-[#F3C9CE] bg-[#FDEAEC] px-4 py-3 text-sm text-[#DE1135]">
          {actionErr}
        </div>
      )}

      {/* =====================================================================
          A4 invoice — printable area. Body rendered in the RECIPIENT's language;
          the tilisiirto giro form is always bilingual FI/SV (standard bank form).
          ===================================================================== */}
      <div
        id="invoice"
        lang={lang}
        className="mx-auto max-w-3xl rounded-lg border border-gray-100 bg-white p-10 text-content shadow-sm"
      >
        {/* ---- Header ---- */}
        <div className="flex items-start justify-between gap-10">
          {/* LEFT: logo + company name */}
          <div className="min-w-0">
            {settings.logo_path && settings.invoice_show_logo !== "false" && (
              <img
                src={`/api/logo?t=${encodeURIComponent(settings.logo_path)}`}
                alt={settings.company_name || ""}
                className="mb-3 h-[96px] w-auto object-contain"
              />
            )}
            <p className="font-display text-2xl font-bold tracking-tight text-content">
              {settings.company_name || "—"}
            </p>
            <div className="mt-3 space-y-0.5 text-sm leading-relaxed text-content-secondary">
              {settings.address && <p className="whitespace-pre-line">{settings.address}</p>}
            </div>
          </div>

          {/* RIGHT: doc title + grey metadata box (Kitsas-style) */}
          <div className="shrink-0">
            <h1 className="mb-1.5 font-display text-2xl font-bold text-content">{t.docTitle}</h1>
            <div className="w-80 border border-gray-400 bg-gray-100 text-sm">
              <MetaRow label={t.invoiceDate} value={fmtDate(invoice.date, lang)} />
              <MetaRow label={t.invoiceNumber} value={String(invoice.number)} />
              {invoice.delivery_date && (
                <MetaRow label={t.deliveryDate} value={fmtDate(invoice.delivery_date, lang)} />
              )}
              {invoice.customer_business_id && (
                <MetaRow label={t.customerBusinessId} value={invoice.customer_business_id} />
              )}
              {invoice.penalty_interest != null && (
                <MetaRow label={t.penaltyInterest} value={`${fmtRate(invoice.penalty_interest, lang)} %`} />
              )}
              {invoice.complaint_days != null && (
                <MetaRow label={t.complaintPeriod} value={`${invoice.complaint_days} ${t.days}`} />
              )}
              <MetaRow label={t.dueDate} value={fmtDate(invoice.due_date, lang)} accent />
            </div>
          </div>
        </div>

        {/* ---- Recipient (plain address block, like the reference) ---- */}
        <div className="mt-10 text-sm leading-relaxed">
          <p className="text-base font-semibold text-content">{invoice.customer_name}</p>
          {invoice.customer_business_id && (
            <p className="text-content-secondary">{t.businessId}: {invoice.customer_business_id}</p>
          )}
          {invoice.customer_address && (
            <p className="whitespace-pre-line text-content-secondary">{invoice.customer_address}</p>
          )}
        </div>

        {/* ---- Subject / otsikko ---- */}
        {invoice.subject && (
          <p className="mt-8 text-base font-bold text-content">{invoice.subject}</p>
        )}

        {/* ---- Line items (grey header row) ---- */}
        <div className="mt-4">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="bg-gray-100 text-xs text-content-secondary">
                <th className="px-2 py-1.5 text-left font-semibold">{t.description}</th>
                <th className="w-16 px-2 py-1.5 text-right font-semibold">{t.quantity}</th>
                <th className="w-24 px-2 py-1.5 text-right font-semibold">{t.unitPrice}</th>
                <th className="w-24 px-2 py-1.5 text-right font-semibold">{t.net}</th>
                <th className="w-16 px-2 py-1.5 text-right font-semibold">{t.vatRate}</th>
                <th className="w-24 px-2 py-1.5 text-right font-semibold">{t.vatAmount}</th>
                <th className="w-28 px-2 py-1.5 text-right font-semibold">{t.lineTotal}</th>
              </tr>
            </thead>
            <tbody>
              {invoice.lines.map((line, i) => {
                const net = line.quantity * line.unit_price;
                const vat = (net * line.vat_rate) / 100;
                const gross = net + vat;
                return (
                  <tr key={i} className="border-b border-gray-100 align-top">
                    <td className="whitespace-pre-line px-2 py-2 text-content">{line.description}</td>
                    <td className="tnum px-2 py-2 text-right text-content-secondary">{fmtQty(line.quantity, lang)}</td>
                    <td className="tnum px-2 py-2 text-right text-content-secondary">{eur(line.unit_price)}</td>
                    <td className="tnum px-2 py-2 text-right text-content">{eur(net)}</td>
                    <td className="tnum px-2 py-2 text-right text-content-secondary">{fmtRate(line.vat_rate, lang)} %</td>
                    <td className="tnum px-2 py-2 text-right text-content-secondary">{eur(vat)}</td>
                    <td className="tnum px-2 py-2 text-right font-medium text-content">{eur(gross)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {/* Grand total, right-aligned under the table */}
          <div className="mt-2 flex justify-end gap-8 px-2 text-base font-bold text-content">
            <span>{t.total}</span>
            <span className="tnum w-28 text-right">{eur(invoice.totals.gross)}</span>
          </div>
        </div>

        {/* ---- VAT breakdown (bottom-left, grey header) ---- */}
        {ratedBreakdown.length > 0 && (
          <div className="mt-8 max-w-md">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="bg-gray-100 text-content-secondary">
                  <th className="px-2 py-1 text-left font-semibold">{t.vatRate}</th>
                  <th className="px-2 py-1 text-right font-semibold">{t.colNet}</th>
                  <th className="px-2 py-1 text-right font-semibold">{t.colVat}</th>
                  <th className="px-2 py-1 text-right font-semibold">{t.colGross}</th>
                </tr>
              </thead>
              <tbody>
                {ratedBreakdown.map((vb) => (
                  <tr key={vb.rate} className="border-b border-gray-100">
                    <td className="px-2 py-1 text-content-secondary">{t.vatRate} {fmtRate(vb.rate, lang)} %</td>
                    <td className="tnum px-2 py-1 text-right text-content">{eur(vb.net)}</td>
                    <td className="tnum px-2 py-1 text-right text-content">{eur(vb.vat)}</td>
                    <td className="tnum px-2 py-1 text-right text-content">{eur(vb.net + vb.vat)}</td>
                  </tr>
                ))}
                <tr className="font-bold text-content">
                  <td className="px-2 py-1">{t.total}</td>
                  <td className="tnum px-2 py-1 text-right">{eur(invoice.totals.net)}</td>
                  <td className="tnum px-2 py-1 text-right">{eur(invoice.totals.vat)}</td>
                  <td className="tnum px-2 py-1 text-right">{eur(invoice.totals.gross)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        )}

        {/* ---- Automatic VAT note for 0 %-rate (reverse charge) ---- */}
        {hasZeroRate && (
          <div className="mt-6 text-sm text-content-secondary">
            <span className="font-medium text-content">{t.vatRate} 0 %: </span>
            {REVERSE_CHARGE_NOTE[lang]}
          </div>
        )}

        {/* ---- Notes ---- */}
        {invoice.notes && (
          <div className="mt-6 text-sm text-content-secondary">
            <span className="font-medium text-content">{t.notesLabel}: </span>
            {invoice.notes}
          </div>
        )}

        {/* =================================================================
            TILISIIRTO — standard Finnish bank-transfer form (always FI/SV)
            ================================================================= */}
        <div className="mt-12 text-content">
          {/* Virtuaaliviivakoodi text line */}
          {code && (
            <p className="mb-1 text-[11px]">
              <span className="font-semibold">Virtuaaliviivakoodi</span>{" "}
              <span className="tnum font-mono tracking-tight">{code}</span>
            </p>
          )}

          {/* Summary bar: Pankki | IBAN | BIC | Viitenumero | Eräpäivä | Yhteensä */}
          <div className="grid grid-cols-[1fr_1.6fr_1fr_1fr_1fr_1fr] border border-black text-xs">
            {[
              ["Pankki", settings.bank_name || "—"],
              ["IBAN", settings.iban || "—"],
              ["BIC", settings.bic || "—"],
              ["Viitenumero", viiteSpaced],
              ["Eräpäivä", fmtDateFi(invoice.due_date)],
              ["Yhteensä", eur(invoice.totals.gross)],
            ].map(([label, value], i) => (
              <div key={i} className={i > 0 ? "border-l border-black px-2 py-1" : "px-2 py-1"}>
                <div className="text-[10px] text-content-tertiary">{label}</div>
                <div className="tnum font-medium">{value}</div>
              </div>
            ))}
          </div>

          {/* Sender info strip */}
          <div className="mt-1 grid grid-cols-3 gap-4 px-1 text-[10px] leading-snug text-content-tertiary">
            <div className="whitespace-pre-line">
              <span className="font-medium text-content-secondary">{settings.company_name}</span>
              {settings.address ? `\n${settings.address}` : ""}
            </div>
            <div>
              {settings.homepage && <div>Kotisivu {settings.homepage}</div>}
              {settings.email && <div>Sähköposti {settings.email}</div>}
              {settings.home_municipality && <div>Kotipaikka {settings.home_municipality}</div>}
            </div>
            <div className="text-right">
              {settings.business_id && <div>Y-tunnus {settings.business_id}</div>}
              {vatNumber && <div>ALV-tunnus {vatNumber}</div>}
            </div>
          </div>

          {/* Giro grid */}
          <div className="mt-1 flex border border-black">
            {/* vertical TILISIIRTO. GIRERING label */}
            <div className="flex w-6 items-center justify-center border-r border-black">
              <span className="rotate-180 text-[9px] font-semibold tracking-wide text-content-secondary [writing-mode:vertical-rl]">
                TILISIIRTO · GIRERING
              </span>
            </div>

            {/* main giro body */}
            <div className="flex-1">
              <div className="flex">
                {/* left labelled cells */}
                <div className="flex-1 border-r border-black">
                  <GiroCell label={"Saajan tilinumero\nMottagarens kontonummer"}>
                    <span className="tnum font-mono text-sm tracking-wide">{settings.iban || "—"}</span>
                  </GiroCell>
                  <GiroCell label={"Saaja\nMottagare"} border>
                    <span className="font-medium">{settings.company_name || "—"}</span>
                    {settings.address && (
                      <span className="mt-0.5 block whitespace-pre-line text-xs text-content-secondary">
                        {settings.address}
                      </span>
                    )}
                  </GiroCell>
                  <GiroCell label={"Maksajan nimi ja osoite\nBetalarens namn och address"} border tall>
                    <span className="font-medium">{invoice.customer_name}</span>
                    {invoice.customer_address && (
                      <span className="mt-0.5 block whitespace-pre-line text-xs text-content-secondary">
                        {invoice.customer_address}
                      </span>
                    )}
                  </GiroCell>
                  <GiroCell label={"Allekirjoitus\nUnderskrift"} border tall>
                    <span className="mt-5 block border-b border-gray-500" />
                  </GiroCell>
                  <GiroCell label={"Tililtä nro\nFrån konto nr"} border>
                    <span className="block h-3" />
                  </GiroCell>
                </div>

                {/* right column: BIC + QR, then ref/due/euro */}
                <div className="w-60 shrink-0">
                  <div className="flex border-b border-black">
                    <div className="flex-1 border-r border-black px-2 py-1">
                      <div className="text-[10px] text-content-tertiary">BIC</div>
                      <div className="text-sm font-medium">{settings.bic || "—"}</div>
                    </div>
                  </div>
                  <div className="flex items-center justify-center border-b border-black p-2">
                    {qr ? <PaymentQR payload={qr} size={104} /> : <div className="h-[104px]" />}
                  </div>
                  <GiroCell label={"Viitenumero\nRef.nr."} border>
                    <span className="tnum font-mono text-sm tracking-wide">{viiteSpaced}</span>
                  </GiroCell>
                  <GiroCell label={"Eräpäivä\nFörfallodag"} border>
                    <span className="tnum font-medium text-[#DE1135]">{fmtDateFi(invoice.due_date)}</span>
                  </GiroCell>
                  <GiroCell label={"Euro"} border>
                    <span className="tnum text-base font-bold">{eur(invoice.totals.gross)}</span>
                  </GiroCell>
                </div>
              </div>

              {/* bottom: barcode (left) + legal note (right) */}
              <div className="flex border-t border-black">
                <div className="flex flex-1 items-end border-r border-black px-4 py-3">
                  {code ? <VirtualBarcode code={code} /> : null}
                </div>
                <div className="w-60 shrink-0 px-2 py-2 text-[8px] leading-tight text-content-tertiary">
                  Maksu välitetään saajalle maksujenvälityksen ehtojen mukaisesti ja vain maksajan
                  ilmoittaman tilinumeron perusteella. Betalning förmedlas till mottagaren enligt
                  villkoren för betalningsförmedling och endast till det kontonummer som betalaren
                  angivit.
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------
// Local presentational helpers
// ---------------------------------------------------------------------------

function MetaRow({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3 px-2 py-1">
      <span className="text-content-secondary">{label}</span>
      <span className={`tnum text-right font-medium ${accent ? "text-[#DE1135]" : "text-content"}`}>
        {value}
      </span>
    </div>
  );
}

function GiroCell({
  label,
  children,
  border,
  tall,
}: {
  label: string;
  children: ReactNode;
  border?: boolean;
  tall?: boolean;
}) {
  return (
    <div className={`px-2 py-1 ${border ? "border-t border-black" : ""}`}>
      <p className="whitespace-pre-line text-[9px] leading-tight text-content-tertiary">{label}</p>
      <div className={`mt-0.5 leading-snug ${tall ? "min-h-[2.25rem]" : ""}`}>{children}</div>
    </div>
  );
}
