"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { PageHeader, Card, Stat, PrimaryButton } from "@/components/ui";
import { eur } from "@/lib/format";
import type { Invoice, InvoiceLine, InvoiceTotals } from "@/lib/invoices";

// ---------------------------------------------------------------------------
// Types used by the list (totals come from the API)
// ---------------------------------------------------------------------------

type InvoiceWithTotals = Invoice & { totals: InvoiceTotals };

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

// Client-side totals mirror of computeTotals — avoids importing server lib.
function clientTotals(lines: { quantity: number; unit_price: number; vat_rate: number }[]): InvoiceTotals {
  let net = 0;
  let vat = 0;
  for (const l of lines) {
    const lineNet = l.quantity * l.unit_price;
    net += lineNet;
    vat += lineNet * (l.vat_rate / 100);
  }
  return { net, vat, gross: net + vat };
}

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

const inputCls =
  "w-full rounded-lg border-2 border-gray-50 bg-gray-50 px-3 py-2 text-sm focus:border-black focus:bg-white focus:outline-none transition-colors";
const labelCls = "mb-1 block text-xs font-medium text-content-secondary";

const VAT_OPTIONS = [25.5, 14, 10, 0];

// ---------------------------------------------------------------------------
// Empty line factory — always safe inside event handlers
// ---------------------------------------------------------------------------

function emptyLine(): InvoiceLine {
  return { description: "", quantity: 1, unit_price: 0, vat_rate: 25.5 };
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default function FakturorPage() {
  const [invoices, setInvoices] = useState<InvoiceWithTotals[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);

  // Form state
  const [customerName, setCustomerName] = useState("");
  const [customerBusinessId, setCustomerBusinessId] = useState("");
  const [customerAddress, setCustomerAddress] = useState("");
  const [invoiceDate, setInvoiceDate] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<InvoiceLine[]>([emptyLine()]);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");

  function loadInvoices() {
    setLoading(true);
    fetch("/api/invoices")
      .then((r) => r.json())
      .then((d) => setInvoices(d.invoices ?? []))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    loadInvoices();
  }, []);

  // Derived stats
  const unpaidTotal = invoices
    .filter((inv) => inv.status !== "paid")
    .reduce((sum, inv) => sum + inv.totals.gross, 0);
  const paidTotal = invoices
    .filter((inv) => inv.status === "paid")
    .reduce((sum, inv) => sum + inv.totals.gross, 0);

  // Live totals for the form
  const formTotals = clientTotals(lines);

  function updateLine(index: number, field: keyof InvoiceLine, raw: string) {
    setLines((prev) => {
      const next = [...prev];
      if (field === "description") {
        next[index] = { ...next[index], description: raw };
      } else if (field === "quantity") {
        next[index] = { ...next[index], quantity: parseFloat(raw) || 0 };
      } else if (field === "unit_price") {
        next[index] = { ...next[index], unit_price: parseFloat(raw) || 0 };
      } else if (field === "vat_rate") {
        next[index] = { ...next[index], vat_rate: parseFloat(raw) || 0 };
      }
      return next;
    });
  }

  function addLine() {
    setLines((prev) => [...prev, emptyLine()]);
  }

  function removeLine(index: number) {
    setLines((prev) => prev.filter((_, i) => i !== index));
  }

  function resetForm() {
    setCustomerName("");
    setCustomerBusinessId("");
    setCustomerAddress("");
    setInvoiceDate("");
    setDueDate("");
    setNotes("");
    setLines([emptyLine()]);
    setFormError("");
  }

  async function handleSave() {
    if (!customerName.trim()) {
      setFormError("Kundnamn är obligatoriskt.");
      return;
    }
    if (!invoiceDate) {
      setFormError("Fakturadatum är obligatoriskt.");
      return;
    }
    if (!dueDate) {
      setFormError("Förfallodag är obligatorisk.");
      return;
    }
    const validLines = lines.filter((l) => l.description.trim());
    if (validLines.length === 0) {
      setFormError("Lägg till minst en fakturarader med beskrivning.");
      return;
    }

    setFormError("");
    setSaving(true);
    try {
      const r = await fetch("/api/invoices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          invoice: {
            date: invoiceDate,
            due_date: dueDate,
            customer_name: customerName.trim(),
            customer_business_id: customerBusinessId.trim() || undefined,
            customer_address: customerAddress.trim() || undefined,
            notes: notes.trim() || undefined,
            lines: validLines,
          },
        }),
      });
      if (!r.ok) {
        const d = await r.json();
        setFormError(d.error ?? "Något gick fel.");
        return;
      }
      resetForm();
      setShowForm(false);
      loadInvoices();
    } catch {
      setFormError("Nätverksfel — kontrollera att appen körs.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="Fakturor"
        description={loading ? undefined : `${invoices.length} fakturor`}
        action={
          <PrimaryButton
            onClick={() => {
              // Set default dates inside the handler — never at module scope
              if (!showForm) {
                const today = new Date();
                const pad = (n: number) => String(n).padStart(2, "0");
                const todayStr = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
                const due = new Date(today);
                due.setDate(due.getDate() + 14);
                const dueStr = `${due.getFullYear()}-${pad(due.getMonth() + 1)}-${pad(due.getDate())}`;
                setInvoiceDate(todayStr);
                setDueDate(dueStr);
              }
              setShowForm((v) => !v);
            }}
          >
            {showForm ? "Avbryt" : "+ Ny faktura"}
          </PrimaryButton>
        }
      />

      {/* Stats */}
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Stat label="Antal fakturor" value={String(invoices.length)} />
        <Stat label="Obetalt" value={eur(unpaidTotal)} sub="Utkast + Skickad" />
        <Stat label="Betalt" value={eur(paidTotal)} />
      </div>

      {/* Inline create form */}
      {showForm && (
        <Card className="mb-6 p-5">
          <h3 className="mb-4 text-sm font-semibold text-content">Ny faktura</h3>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {/* Customer name */}
            <div>
              <label className={labelCls}>Kundnamn *</label>
              <input
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Kund Ab"
                className={inputCls}
              />
            </div>
            {/* Business ID */}
            <div>
              <label className={labelCls}>FO-nummer (Y-tunnus)</label>
              <input
                type="text"
                value={customerBusinessId}
                onChange={(e) => setCustomerBusinessId(e.target.value)}
                placeholder="1234567-8"
                className={inputCls}
              />
            </div>
            {/* Fakturadatum */}
            <div>
              <label className={labelCls}>Fakturadatum *</label>
              <input
                type="date"
                value={invoiceDate}
                onChange={(e) => setInvoiceDate(e.target.value)}
                className={inputCls}
              />
            </div>
            {/* Förfallodag */}
            <div>
              <label className={labelCls}>Förfallodag *</label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className={inputCls}
              />
            </div>
            {/* Address */}
            <div className="sm:col-span-2 lg:col-span-2">
              <label className={labelCls}>Kundadress</label>
              <input
                type="text"
                value={customerAddress}
                onChange={(e) => setCustomerAddress(e.target.value)}
                placeholder="Gatan 1, 00100 Helsingfors"
                className={inputCls}
              />
            </div>
          </div>

          {/* Line items */}
          <div className="mt-5">
            <p className="mb-2 text-xs font-medium text-content-secondary">Fakturarader</p>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-100">
                    <th className="pb-2 text-left text-xs font-medium text-content-secondary">Beskrivning</th>
                    <th className="w-20 pb-2 text-right text-xs font-medium text-content-secondary">Antal</th>
                    <th className="w-28 pb-2 text-right text-xs font-medium text-content-secondary">À-pris</th>
                    <th className="w-24 pb-2 text-right text-xs font-medium text-content-secondary">Moms %</th>
                    <th className="w-24 pb-2 text-right text-xs font-medium text-content-secondary">Belopp</th>
                    <th className="w-8 pb-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {lines.map((line, i) => {
                    const lineGross = line.quantity * line.unit_price * (1 + line.vat_rate / 100);
                    return (
                      <tr key={i}>
                        <td className="py-1.5 pr-2">
                          <input
                            type="text"
                            value={line.description}
                            onChange={(e) => updateLine(i, "description", e.target.value)}
                            placeholder="Konsulttjänst"
                            className={inputCls}
                          />
                        </td>
                        <td className="py-1.5 pr-2">
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={line.quantity}
                            onChange={(e) => updateLine(i, "quantity", e.target.value)}
                            className={`${inputCls} text-right`}
                          />
                        </td>
                        <td className="py-1.5 pr-2">
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={line.unit_price}
                            onChange={(e) => updateLine(i, "unit_price", e.target.value)}
                            className={`${inputCls} text-right`}
                          />
                        </td>
                        <td className="py-1.5 pr-2">
                          <select
                            value={line.vat_rate}
                            onChange={(e) => updateLine(i, "vat_rate", e.target.value)}
                            className={inputCls}
                          >
                            {VAT_OPTIONS.map((r) => (
                              <option key={r} value={r}>
                                {r} %
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="tnum py-1.5 pr-2 text-right text-sm text-content">
                          {eur(lineGross)}
                        </td>
                        <td className="py-1.5">
                          {lines.length > 1 && (
                            <button
                              type="button"
                              onClick={() => removeLine(i)}
                              className="rounded p-1 text-gray-400 hover:bg-gray-100 hover:text-content-secondary"
                              title="Ta bort rad"
                            >
                              ×
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <button
              type="button"
              onClick={addLine}
              className="mt-2 text-xs font-medium text-[#276EF1] hover:underline"
            >
              + Rad
            </button>
          </div>

          {/* Live totals */}
          <div className="mt-4 flex justify-end">
            <div className="w-64 space-y-1 text-sm">
              <div className="flex justify-between text-content-secondary">
                <span>Netto</span>
                <span className="tnum">{eur(formTotals.net)}</span>
              </div>
              <div className="flex justify-between text-content-secondary">
                <span>Moms</span>
                <span className="tnum">{eur(formTotals.vat)}</span>
              </div>
              <div className="flex justify-between border-t border-gray-100 pt-1 font-semibold text-content">
                <span>Summa</span>
                <span className="tnum">{eur(formTotals.gross)}</span>
              </div>
            </div>
          </div>

          {/* Notes */}
          <div className="mt-4">
            <label className={labelCls}>Noteringar</label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
              placeholder="Valfria noter på fakturan…"
              className={`${inputCls} resize-none`}
            />
          </div>

          {/* Error + save */}
          {formError && (
            <p className="mt-3 text-sm text-[#DE1135]">{formError}</p>
          )}
          <div className="mt-4 flex gap-3">
            <PrimaryButton onClick={handleSave} disabled={saving}>
              {saving ? "Sparar…" : "Spara faktura"}
            </PrimaryButton>
            <button
              type="button"
              onClick={() => { resetForm(); setShowForm(false); }}
              className="rounded-lg px-4 py-2 text-sm font-medium text-content-secondary hover:bg-gray-50 transition-colors"
            >
              Avbryt
            </button>
          </div>
        </Card>
      )}

      {/* Invoice list */}
      <Card>
        {loading ? (
          <p className="px-5 py-10 text-center text-sm text-content-tertiary">Laddar…</p>
        ) : invoices.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-content-tertiary">
            Inga fakturor ännu — skapa din första med knappen ovan.
          </p>
        ) : (
          <>
            {/* Table header */}
            <div className="hidden border-b border-gray-100 px-5 py-2 sm:grid sm:grid-cols-[80px_1fr_140px_120px_100px] sm:gap-4">
              <span className="text-xs font-medium text-content-secondary">Nr</span>
              <span className="text-xs font-medium text-content-secondary">Kund</span>
              <span className="text-xs font-medium text-content-secondary">Fakturadatum</span>
              <span className="text-right text-xs font-medium text-content-secondary">Summa</span>
              <span className="text-xs font-medium text-content-secondary">Status</span>
            </div>

            <ul className="divide-y divide-gray-100">
              {invoices.map((inv) => (
                <li key={inv.id}>
                  <Link
                    href={`/fakturor/${inv.id}`}
                    className="flex flex-col gap-1 px-5 py-3 transition-colors hover:bg-gray-50 sm:grid sm:grid-cols-[80px_1fr_140px_120px_100px] sm:items-center sm:gap-4"
                  >
                    <span className="tnum text-sm font-medium text-content">#{inv.number}</span>
                    <span className="truncate text-sm text-content">{inv.customer_name}</span>
                    <span className="tnum text-xs text-content-tertiary">{inv.date}</span>
                    <span className="tnum text-right text-sm font-semibold text-content">
                      {eur(inv.totals.gross)}
                    </span>
                    <span
                      className={`inline-flex w-fit items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_CLS[inv.status]}`}
                    >
                      {STATUS_LABELS[inv.status]}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>
    </div>
  );
}
