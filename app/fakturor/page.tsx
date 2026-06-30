"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { PageHeader, Card, Stat, PrimaryButton } from "@/components/ui";
import { eur } from "@/lib/format";
import type { Invoice, InvoiceLine, InvoiceTotals } from "@/lib/invoices";
import type { Customer } from "@/lib/customers";
import type { Service } from "@/lib/services";
import { INVOICE_LANGS } from "@/lib/invoice-i18n";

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
  draft: "bg-surface-muted text-content-tertiary",
  sent: "bg-[#EFF4FE] text-[#276EF1]",
  paid: "bg-[#EAF6ED] text-[#0E8345]",
};

const inputCls =
  "w-full rounded-lg border-2 border-border bg-surface-muted px-3 py-2 text-sm focus:border-content focus:bg-surface focus:outline-none transition-colors";
const labelCls = "mb-1 block text-xs font-medium text-content-secondary";

// Finnish VAT rates (2026): standard 25,5 %; reduced 13,5 % (was 14 % until 31.12.2025)
// and 10 %; plus 0 %. The 14 % rate no longer applies to invoices dated in 2026.
const VAT_OPTIONS = [25.5, 13.5, 10, 0];

// Laskutustapa — billing method (Kitsas "Asiakkaan tiedot"). Stable keys, Swedish labels.
const BILLING_METHODS: { value: string; label: string }[] = [
  { value: "print", label: "Utskrift" },
  { value: "einvoice", label: "Nätfaktura (verkkolasku)" },
  { value: "email", label: "E-post" },
];

const pad2 = (n: number) => String(n).padStart(2, "0");

/** Today as an ISO date (YYYY-MM-DD), local time. */
function isoToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/** ISO date + N days → ISO date, or null if the input isn't a valid YYYY-MM-DD. */
function isoAddDays(dateStr: string, days: number): string | null {
  if (!dateStr) return null;
  const parts = dateStr.split("-").map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return null;
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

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

  // Edit-mode state
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editingNumber, setEditingNumber] = useState<number | null>(null);

  // Form state
  const [customerName, setCustomerName] = useState("");
  const [customerBusinessId, setCustomerBusinessId] = useState("");
  // Structured customer address + details ("Asiakkaan tiedot")
  const [customerStreet, setCustomerStreet] = useState(""); // Lähiosoite
  const [customerPostalCode, setCustomerPostalCode] = useState(""); // Postinumero
  const [customerCity, setCustomerCity] = useState(""); // Postitoimipaikka
  const [customerCountry, setCustomerCountry] = useState("FI"); // Maa
  const [customerPhone, setCustomerPhone] = useState(""); // Puhelinnumero
  const [customerEmail, setCustomerEmail] = useState(""); // Sähköposti
  const [customerBillingMethod, setCustomerBillingMethod] = useState("print"); // Laskutustapa
  const [customerPaymentTerm, setCustomerPaymentTerm] = useState(""); // Maksuaika (days); blank = app default
  const [invoiceDate, setInvoiceDate] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<InvoiceLine[]>([emptyLine()]);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");

  // Saved customers + picker
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [customerId, setCustomerId] = useState<number | null>(null);

  // Per-invoice metadata
  const [language, setLanguage] = useState("fi");
  const [subject, setSubject] = useState("");
  const [deliveryDate, setDeliveryDate] = useState("");
  const [penaltyInterest, setPenaltyInterest] = useState("");
  const [complaintDays, setComplaintDays] = useState("");

  // App-level defaults from settings (used when (re)opening the form)
  const [defaultLanguage, setDefaultLanguage] = useState("fi");
  const [defaultPenaltyInterest, setDefaultPenaltyInterest] = useState("");
  const [defaultComplaintDays, setDefaultComplaintDays] = useState("");
  const [defaultDueDays, setDefaultDueDays] = useState("14");

  // Services / price list
  const [services, setServices] = useState<Service[]>([]);
  const [showServices, setShowServices] = useState(false);
  const [newService, setNewService] = useState({ name: "", unit: "kpl", unit_price: "", vat_rate: "25.5" });
  const [serviceError, setServiceError] = useState("");
  const [savingService, setSavingService] = useState(false);

  function loadInvoices() {
    setLoading(true);
    fetch("/api/invoices")
      .then((r) => r.json())
      .then((d) => setInvoices(d.invoices ?? []))
      .finally(() => setLoading(false));
  }

  function loadCustomers() {
    fetch("/api/customers")
      .then((r) => r.json())
      .then((d) => setCustomers(d.customers ?? []))
      .catch(() => {});
  }

  function loadServices() {
    fetch("/api/services")
      .then((r) => r.json())
      .then((d) => setServices(d.services ?? []))
      .catch(() => {});
  }

  useEffect(() => {
    loadInvoices();
    loadCustomers();
    loadServices();
    // App-level defaults for new invoices (language, penalty, complaint period)
    fetch("/api/settings")
      .then((r) => r.json())
      .then((d) => {
        const s = (d.settings ?? {}) as Record<string, string>;
        const lang = s.invoice_default_language || "fi";
        setDefaultLanguage(lang);
        setDefaultPenaltyInterest(s.penalty_interest_default ?? "");
        setDefaultComplaintDays(s.complaint_days_default ?? "");
        setDefaultDueDays(s.due_days_default || "14");
        // Prefill the (not-yet-opened) form with the app defaults.
        setLanguage(lang);
        setPenaltyInterest(s.penalty_interest_default ?? "");
        setComplaintDays(s.complaint_days_default ?? "");
      })
      .catch(() => {});
  }, []);

  // Edit mode: read ?edit=<id> from the URL on mount (client-only, no Suspense needed)
  useEffect(() => {
    const idParam = new URLSearchParams(window.location.search).get("edit");
    if (!idParam) return;
    const id = parseInt(idParam, 10);
    if (isNaN(id)) return;

    fetch(`/api/invoices/${id}`)
      .then((r) => r.json())
      .then((d) => {
        const inv = d.invoice;
        if (!inv || inv.status !== "draft") return;

        setEditingId(inv.id);
        setEditingNumber(inv.number ?? null);

        setCustomerName(inv.customer_name ?? "");
        setCustomerBusinessId(inv.customer_business_id ?? "");
        setCustomerId(inv.customer_id ?? null);
        // Structured customer fields aren't snapshotted on the invoice — pull them
        // from the linked customer record; fall back to the address snapshot.
        if (inv.customer_id) {
          fetch(`/api/customers/${inv.customer_id}`)
            .then((r) => (r.ok ? r.json() : null))
            .then((cd) => {
              const c = cd?.customer;
              if (c) {
                setCustomerStreet(c.street_address ?? c.address ?? "");
                setCustomerPostalCode(c.postal_code ?? "");
                setCustomerCity(c.city ?? "");
                setCustomerCountry(c.country || "FI");
                setCustomerPhone(c.phone ?? "");
                setCustomerEmail(c.email ?? "");
                setCustomerBillingMethod(c.billing_method || "print");
                if (c.payment_term_days != null) setCustomerPaymentTerm(String(c.payment_term_days));
              } else {
                setCustomerStreet(inv.customer_address ?? "");
              }
            })
            .catch(() => setCustomerStreet(inv.customer_address ?? ""));
        } else {
          setCustomerStreet(inv.customer_address ?? "");
        }
        setInvoiceDate(inv.date ?? "");
        setDueDate(inv.due_date ?? "");
        setNotes(inv.notes ?? "");
        setLanguage(inv.language ?? "fi");
        setSubject(inv.subject ?? "");
        setDeliveryDate(inv.delivery_date ?? "");
        setPenaltyInterest(inv.penalty_interest != null ? String(inv.penalty_interest) : "");
        setComplaintDays(inv.complaint_days != null ? String(inv.complaint_days) : "");

        const fetchedLines: InvoiceLine[] =
          Array.isArray(inv.lines) && inv.lines.length > 0
            ? inv.lines.map((l: InvoiceLine) => ({
                description: l.description,
                quantity: l.quantity,
                unit_price: l.unit_price,
                vat_rate: l.vat_rate,
              }))
            : [emptyLine()];
        setLines(fetchedLines);

        setShowForm(true);
      })
      .catch(() => {});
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

  // --- Payment term (Maksuaika) + due date -----------------------------------
  // The picked customer's term wins; otherwise the app-level default.
  function termDaysFrom(termStr: string): number {
    const fromCustomer = parseInt(termStr, 10);
    if (termStr.trim() !== "" && !isNaN(fromCustomer)) return fromCustomer;
    const fromDefault = parseInt(defaultDueDays, 10);
    return isNaN(fromDefault) ? 14 : fromDefault;
  }

  // Recompute the due date from an invoice date + term, without clobbering a
  // blank invoice date.
  function recomputeDue(dateStr: string, termStr: string) {
    const due = isoAddDays(dateStr, termDaysFrom(termStr));
    if (due) setDueDate(due);
  }

  // Compose the structured address into the single multi-line snapshot the
  // invoice document renders. The country line is shown only for non-domestic
  // customers (Kitsas omits "Suomi" on domestic invoices).
  function composeAddress(): string {
    const lines: string[] = [];
    if (customerStreet.trim()) lines.push(customerStreet.trim());
    const cityLine = [customerPostalCode.trim(), customerCity.trim()].filter(Boolean).join(" ");
    if (cityLine) lines.push(cityLine);
    const country = customerCountry.trim();
    const domestic = ["", "FI", "FIN", "FINLAND", "SUOMI"].includes(country.toUpperCase());
    if (!domestic) lines.push(country);
    return lines.join("\n");
  }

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

  // --- Saved-customer picker -------------------------------------------------

  function pickCustomer(idRaw: string) {
    if (!idRaw) {
      setCustomerId(null);
      return;
    }
    const id = parseInt(idRaw, 10);
    const c = customers.find((x) => x.id === id);
    if (!c) {
      setCustomerId(null);
      return;
    }
    setCustomerId(c.id);
    setCustomerName(c.name);
    setCustomerBusinessId(c.business_id ?? "");
    // Structured address — fall back to the legacy single-line address in the
    // street field so older customers don't lose their address.
    setCustomerStreet(c.street_address ?? c.address ?? "");
    setCustomerPostalCode(c.postal_code ?? "");
    setCustomerCity(c.city ?? "");
    setCustomerCountry(c.country || "FI");
    setCustomerPhone(c.phone ?? "");
    setCustomerEmail(c.email ?? "");
    setCustomerBillingMethod(c.billing_method || "print");
    const term = c.payment_term_days != null ? String(c.payment_term_days) : "";
    setCustomerPaymentTerm(term);
    setLanguage(c.language || defaultLanguage || "fi");
    // Apply the customer's payment term to the due date.
    recomputeDue(invoiceDate, term);
  }

  // Editing the identifying fields means it is no longer the picked customer.
  function editCustomerName(v: string) {
    setCustomerName(v);
    setCustomerId(null);
  }
  function editCustomerBusinessId(v: string) {
    setCustomerBusinessId(v);
    setCustomerId(null);
  }

  // --- Services / price list -------------------------------------------------

  function insertService(s: Service) {
    setLines((prev) => [
      ...prev,
      { description: s.name, quantity: 1, unit_price: s.unit_price, vat_rate: s.vat_rate },
    ]);
  }

  async function handleCreateService() {
    if (!newService.name.trim()) {
      setServiceError("Tjänstens namn är obligatoriskt.");
      return;
    }
    setServiceError("");
    setSavingService(true);
    try {
      const r = await fetch("/api/services", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          service: {
            name: newService.name.trim(),
            unit: newService.unit.trim() || "kpl",
            unit_price: parseFloat(newService.unit_price) || 0,
            vat_rate: parseFloat(newService.vat_rate) || 0,
          },
        }),
      });
      if (!r.ok) {
        const d = await r.json();
        setServiceError(d.error ?? "Kunde inte spara tjänsten.");
        return;
      }
      setNewService({ name: "", unit: "kpl", unit_price: "", vat_rate: "25.5" });
      loadServices();
    } catch {
      setServiceError("Nätverksfel — kontrollera att appen körs.");
    } finally {
      setSavingService(false);
    }
  }

  async function handleDeleteService(s: Service) {
    if (!confirm(`Ta bort tjänsten "${s.name}"?`)) return;
    try {
      const r = await fetch(`/api/services/${s.id}`, { method: "DELETE" });
      if (r.ok) loadServices();
    } catch {
      /* ignore — list simply stays as-is */
    }
  }

  function resetForm() {
    setCustomerName("");
    setCustomerBusinessId("");
    setCustomerStreet("");
    setCustomerPostalCode("");
    setCustomerCity("");
    setCustomerCountry("FI");
    setCustomerPhone("");
    setCustomerEmail("");
    setCustomerBillingMethod("print");
    setCustomerPaymentTerm("");
    setCustomerId(null);
    setInvoiceDate("");
    setDueDate("");
    setNotes("");
    setLines([emptyLine()]);
    setLanguage(defaultLanguage || "fi");
    setSubject("");
    setDeliveryDate("");
    setPenaltyInterest(defaultPenaltyInterest);
    setComplaintDays(defaultComplaintDays);
    setFormError("");
    setEditingId(null);
    setEditingNumber(null);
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

    const composedAddress = composeAddress();
    const invoiceBody = {
      invoice: {
        date: invoiceDate,
        due_date: dueDate,
        customer_name: customerName.trim(),
        customer_business_id: customerBusinessId.trim() || undefined,
        customer_address: composedAddress || undefined,
        // Structured customer fields — persisted on the saved customer record.
        customer_street_address: customerStreet.trim() || null,
        customer_postal_code: customerPostalCode.trim() || null,
        customer_city: customerCity.trim() || null,
        customer_country: customerCountry.trim() || "FI",
        customer_phone: customerPhone.trim() || null,
        customer_email: customerEmail.trim() || null,
        customer_billing_method: customerBillingMethod || null,
        customer_payment_term_days: customerPaymentTerm.trim()
          ? parseInt(customerPaymentTerm, 10)
          : null,
        notes: notes.trim() || undefined,
        language,
        subject: subject.trim() || null,
        customer_id: customerId,
        delivery_date: deliveryDate || null,
        penalty_interest: penaltyInterest.trim() ? parseFloat(penaltyInterest) : null,
        complaint_days: complaintDays.trim() ? parseInt(complaintDays, 10) : null,
        lines: validLines,
      },
    };

    try {
      const isEdit = editingId !== null;
      const url = isEdit ? `/api/invoices/${editingId}` : "/api/invoices";
      const method = isEdit ? "PUT" : "POST";

      const r = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(invoiceBody),
      });
      if (!r.ok) {
        const d = await r.json();
        setFormError(d.error ?? "Något gick fel.");
        return;
      }
      resetForm();
      setShowForm(false);
      loadInvoices();
      loadCustomers();
      if (isEdit) {
        window.history.replaceState({}, "", "/fakturor");
      }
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
              if (showForm) {
                // Closing — clear edit state + URL param
                resetForm();
                setShowForm(false);
                window.history.replaceState({}, "", "/fakturor");
              } else {
                // Opening a brand-new form — set default dates (no customer yet,
                // so the app-level default payment term applies).
                const todayStr = isoToday();
                setInvoiceDate(todayStr);
                setDueDate(isoAddDays(todayStr, termDaysFrom(customerPaymentTerm)) ?? todayStr);
                setShowForm(true);
              }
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
          <h3 className="mb-4 text-sm font-semibold text-content">
            {editingId !== null ? `Redigera faktura #${editingNumber}` : "Ny faktura"}
          </h3>

          {/* Saved-customer picker + invoice language */}
          <div className="mb-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label className={labelCls}>Välj sparad kund (eller skriv ny nedan)</label>
              <select
                value={customerId ?? ""}
                onChange={(e) => pickCustomer(e.target.value)}
                className={inputCls}
              >
                <option value="">— Ny kund —</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>Fakturaspråk</label>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className={inputCls}
              >
                {INVOICE_LANGS.map((l) => (
                  <option key={l.value} value={l.value}>
                    {l.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {/* ---- Customer details (Asiakkaan tiedot) ---- */}
            <p className="-mb-1 text-xs font-semibold uppercase tracking-wide text-content-tertiary sm:col-span-2 lg:col-span-3">
              Kunduppgifter
            </p>
            {/* Customer name */}
            <div>
              <label className={labelCls}>Kundnamn *</label>
              <input
                type="text"
                value={customerName}
                onChange={(e) => editCustomerName(e.target.value)}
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
                onChange={(e) => editCustomerBusinessId(e.target.value)}
                placeholder="1234567-8"
                className={inputCls}
              />
            </div>
            {/* Telefon */}
            <div>
              <label className={labelCls}>Telefon</label>
              <input
                type="tel"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="+358 40 123 4567"
                className={inputCls}
              />
            </div>
            {/* Gatuadress (Lähiosoite) */}
            <div>
              <label className={labelCls}>Gatuadress</label>
              <input
                type="text"
                value={customerStreet}
                onChange={(e) => setCustomerStreet(e.target.value)}
                placeholder="Gatan 1"
                className={inputCls}
              />
            </div>
            {/* Postnummer (Postinumero) */}
            <div>
              <label className={labelCls}>Postnummer</label>
              <input
                type="text"
                value={customerPostalCode}
                onChange={(e) => setCustomerPostalCode(e.target.value)}
                placeholder="00100"
                className={inputCls}
              />
            </div>
            {/* Postort (Postitoimipaikka) */}
            <div>
              <label className={labelCls}>Postort</label>
              <input
                type="text"
                value={customerCity}
                onChange={(e) => setCustomerCity(e.target.value)}
                placeholder="Helsingfors"
                className={inputCls}
              />
            </div>
            {/* Land (Maa) */}
            <div>
              <label className={labelCls}>Land</label>
              <input
                type="text"
                value={customerCountry}
                onChange={(e) => setCustomerCountry(e.target.value)}
                placeholder="FI"
                className={inputCls}
              />
            </div>
            {/* E-post (Sähköposti) */}
            <div>
              <label className={labelCls}>E-post</label>
              <input
                type="email"
                value={customerEmail}
                onChange={(e) => setCustomerEmail(e.target.value)}
                placeholder="faktura@kund.fi"
                className={inputCls}
              />
            </div>
            {/* Faktureringssätt (Laskutustapa) */}
            <div>
              <label className={labelCls}>Faktureringssätt</label>
              <select
                value={customerBillingMethod}
                onChange={(e) => setCustomerBillingMethod(e.target.value)}
                className={inputCls}
              >
                {BILLING_METHODS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>

            {/* ---- Invoice details ---- */}
            <p className="-mb-1 mt-2 text-xs font-semibold uppercase tracking-wide text-content-tertiary sm:col-span-2 lg:col-span-3">
              Fakturauppgifter
            </p>
            {/* Fakturadatum */}
            <div>
              <label className={labelCls}>Fakturadatum *</label>
              <input
                type="date"
                value={invoiceDate}
                onChange={(e) => {
                  const newDate = e.target.value;
                  setInvoiceDate(newDate);
                  recomputeDue(newDate, customerPaymentTerm);
                }}
                className={inputCls}
              />
            </div>
            {/* Betalningstid (Maksuaika) — drives the due date */}
            <div>
              <label className={labelCls}>Betalningstid (dagar)</label>
              <input
                type="number"
                min="0"
                step="1"
                value={customerPaymentTerm}
                onChange={(e) => {
                  const v = e.target.value;
                  setCustomerPaymentTerm(v);
                  recomputeDue(invoiceDate, v);
                }}
                placeholder={defaultDueDays || "14"}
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
            {/* Leveransdatum */}
            <div>
              <label className={labelCls}>Leveransdatum</label>
              <input
                type="date"
                value={deliveryDate}
                onChange={(e) => setDeliveryDate(e.target.value)}
                className={inputCls}
              />
            </div>
            {/* Dröjsmålsränta */}
            <div>
              <label className={labelCls}>Dröjsmålsränta %</label>
              <input
                type="number"
                min="0"
                step="0.1"
                value={penaltyInterest}
                onChange={(e) => setPenaltyInterest(e.target.value)}
                placeholder="8"
                className={inputCls}
              />
            </div>
            {/* Anmärkningstid */}
            <div>
              <label className={labelCls}>Anmärkningstid (dagar)</label>
              <input
                type="number"
                min="0"
                step="1"
                value={complaintDays}
                onChange={(e) => setComplaintDays(e.target.value)}
                placeholder="8"
                className={inputCls}
              />
            </div>
            {/* Fakturarubrik / aihe */}
            <div className="sm:col-span-2 lg:col-span-3">
              <label className={labelCls}>Fakturarubrik (valfri)</label>
              <input
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="t.ex. Björn Borg Helsinki10, 2026"
                className={inputCls}
              />
            </div>
          </div>

          {/* Services / price list (collapsed by default) */}
          <div className="mt-5 rounded-lg border border-border bg-surface-muted/50">
            <button
              type="button"
              onClick={() => setShowServices((v) => !v)}
              className="flex w-full items-center justify-between px-3 py-2 text-xs font-medium text-content-secondary hover:text-content"
            >
              <span>Tjänster / prislista</span>
              <span className="text-content-tertiary">{showServices ? "▴" : "▾"}</span>
            </button>

            {showServices && (
              <div className="border-t border-border px-3 py-3">
                {/* Clickable service chips */}
                {services.length === 0 ? (
                  <p className="text-xs text-content-tertiary">Inga tjänster sparade ännu.</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {services.map((s) => (
                      <span
                        key={s.id}
                        className="inline-flex items-center gap-1 rounded-full border border-border bg-surface py-1 pl-3 pr-1 text-xs"
                      >
                        <button
                          type="button"
                          onClick={() => insertService(s)}
                          className="text-left font-medium text-content hover:text-[#276EF1]"
                          title="Lägg till som fakturarad"
                        >
                          {s.name}{" "}
                          <span className="font-normal text-content-tertiary">
                            ({eur(s.unit_price)} + moms {s.vat_rate} %, per {s.unit})
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteService(s)}
                          className="rounded p-0.5 text-content-tertiary hover:bg-surface-muted hover:text-[#DE1135]"
                          title="Ta bort tjänst"
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                {/* New service mini-form */}
                <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_70px_90px_90px_auto]">
                  <input
                    type="text"
                    value={newService.name}
                    onChange={(e) => setNewService((p) => ({ ...p, name: e.target.value }))}
                    placeholder="Ny tjänst"
                    className={inputCls}
                  />
                  <input
                    type="text"
                    value={newService.unit}
                    onChange={(e) => setNewService((p) => ({ ...p, unit: e.target.value }))}
                    placeholder="enhet"
                    className={inputCls}
                  />
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={newService.unit_price}
                    onChange={(e) => setNewService((p) => ({ ...p, unit_price: e.target.value }))}
                    placeholder="à-pris"
                    className={`${inputCls} text-right`}
                  />
                  <select
                    value={newService.vat_rate}
                    onChange={(e) => setNewService((p) => ({ ...p, vat_rate: e.target.value }))}
                    className={inputCls}
                  >
                    {VAT_OPTIONS.map((r) => (
                      <option key={r} value={r}>
                        {r} %
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={handleCreateService}
                    disabled={savingService}
                    className="rounded-lg bg-content px-3 py-2 text-xs font-medium text-surface transition hover:opacity-90 disabled:opacity-40"
                  >
                    {savingService ? "Sparar…" : "Ny tjänst"}
                  </button>
                </div>
                {serviceError && <p className="mt-2 text-xs text-[#DE1135]">{serviceError}</p>}
              </div>
            )}
          </div>

          {/* Line items */}
          <div className="mt-5">
            <p className="mb-2 text-xs font-medium text-content-secondary">Fakturarader</p>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border">
                    <th className="pb-2 text-left text-xs font-medium text-content-secondary">Beskrivning</th>
                    <th className="w-20 pb-2 text-right text-xs font-medium text-content-secondary">Antal</th>
                    <th className="w-28 pb-2 text-right text-xs font-medium text-content-secondary">À-pris</th>
                    <th className="w-24 pb-2 text-right text-xs font-medium text-content-secondary">Moms %</th>
                    <th className="w-24 pb-2 text-right text-xs font-medium text-content-secondary">Belopp</th>
                    <th className="w-8 pb-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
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
                              className="rounded p-1 text-content-tertiary hover:bg-surface-muted hover:text-content-secondary"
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
              <div className="flex justify-between border-t border-border pt-1 font-semibold text-content">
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
              {saving
                ? "Sparar…"
                : editingId !== null
                ? "Spara ändringar"
                : "Spara faktura"}
            </PrimaryButton>
            <button
              type="button"
              onClick={() => {
                resetForm();
                setShowForm(false);
                window.history.replaceState({}, "", "/fakturor");
              }}
              className="rounded-lg px-4 py-2 text-sm font-medium text-content-secondary hover:bg-surface-muted transition-colors"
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
            <div className="hidden border-b border-border px-5 py-2 sm:grid sm:grid-cols-[80px_1fr_140px_120px_100px] sm:gap-4">
              <span className="text-xs font-medium text-content-secondary">Nr</span>
              <span className="text-xs font-medium text-content-secondary">Kund</span>
              <span className="text-xs font-medium text-content-secondary">Fakturadatum</span>
              <span className="text-right text-xs font-medium text-content-secondary">Summa</span>
              <span className="text-xs font-medium text-content-secondary">Status</span>
            </div>

            <ul className="divide-y divide-border">
              {invoices.map((inv) => (
                <li key={inv.id}>
                  <Link
                    href={`/fakturor/${inv.id}`}
                    className="flex flex-col gap-1 px-5 py-3 transition-colors hover:bg-surface-muted sm:grid sm:grid-cols-[80px_1fr_140px_120px_100px] sm:items-center sm:gap-4"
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
