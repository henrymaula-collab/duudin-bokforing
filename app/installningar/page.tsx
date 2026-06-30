"use client";

import { useEffect, useRef, useState } from "react";
import type { Settings } from "@/lib/types";
import { PageHeader, Card, PrimaryButton } from "@/components/ui";

// Field descriptor type for form rendering.
type FieldDef = {
  key: string;
  label: string;
  type: "text" | "date" | "select";
  options?: { value: string; label: string }[];
};

const COMPANY_FIELDS: FieldDef[] = [
  { key: "company_name", label: "Företagsnamn", type: "text" },
  { key: "business_id", label: "Y-tunnus", type: "text" },
  { key: "iban", label: "IBAN", type: "text" },
  { key: "bic", label: "BIC", type: "text" },
  { key: "address", label: "Adress", type: "text" },
  { key: "home_municipality", label: "Hemkommun", type: "text" },
];

const VAT_FIELDS: FieldDef[] = [
  {
    key: "vat_liable",
    label: "Momsskyldig",
    type: "select",
    options: [
      { value: "true", label: "Ja" },
      { value: "false", label: "Nej" },
    ],
  },
  {
    key: "vat_period",
    label: "Momsperiod",
    type: "select",
    options: [
      { value: "month", label: "Månad" },
      { value: "quarter", label: "Kvartal" },
      { value: "year", label: "År" },
    ],
  },
];

const ACCOUNTING_FIELDS: FieldDef[] = [
  { key: "fiscal_year_start", label: "Räkenskapsår börjar", type: "date" },
  { key: "fiscal_year_end", label: "Räkenskapsår slutar", type: "date" },
  { key: "default_sales_account", label: "Standard försäljningskonto", type: "text" },
  { key: "default_bank_account", label: "Standard bankkonto", type: "text" },
];

const CONTACT_FIELDS: FieldDef[] = [
  { key: "bank_name", label: "Bank (för tilisiirto)", type: "text" },
  { key: "email", label: "E-post", type: "text" },
  { key: "homepage", label: "Webbplats", type: "text" },
];

const INVOICE_FIELDS: FieldDef[] = [
  {
    key: "invoice_show_logo",
    label: "Visa logga på faktura",
    type: "select",
    options: [
      { value: "true", label: "Ja" },
      { value: "false", label: "Nej" },
    ],
  },
  {
    key: "invoice_default_language",
    label: "Standardspråk på faktura",
    type: "select",
    options: [
      { value: "fi", label: "Finska" },
      { value: "sv", label: "Svenska" },
      { value: "en", label: "Engelska" },
    ],
  },
  { key: "penalty_interest_default", label: "Dröjsmålsränta % (standard)", type: "text" },
  { key: "complaint_days_default", label: "Anmärkningstid, dagar (standard)", type: "text" },
  { key: "due_days_default", label: "Betalningstid, dagar (standard)", type: "text" },
];

const inputCls =
  "w-full rounded-lg border-2 border-border bg-surface-muted px-3 py-2 text-sm focus:border-content focus:bg-surface focus:outline-none transition-colors";
const labelCls = "mb-1 block text-xs font-medium text-content-secondary";

// ── Logo upload control ───────────────────────────────────────────────────────

function LogoUpload({
  logoPath,
  onLogoChange,
}: {
  logoPath: string;
  onLogoChange?: (path: string) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  // Cache-busting token so <img> re-fetches after a new upload.
  const [cacheBust, setCacheBust] = useState(() => Date.now());

  // Tell the rest of the app (sidebar brand mark) to refresh.
  function notifyChange(path: string) {
    onLogoChange?.(path);
    window.dispatchEvent(new Event("duudin:logo-changed"));
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError("");
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const r = await fetch("/api/logo", { method: "POST", body: fd });
      if (!r.ok) {
        const d = (await r.json()) as { error?: string };
        setError(d.error ?? "Uppladdningen misslyckades.");
      } else {
        const d = (await r.json()) as { logo_path?: string };
        setCacheBust(Date.now());
        notifyChange(d.logo_path ?? "logo");
      }
    } catch {
      setError("Nätverksfel vid uppladdning.");
    } finally {
      setUploading(false);
      // Reset input so the same file can be re-selected after a removal.
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function handleRemove() {
    setError("");
    const r = await fetch("/api/logo", { method: "DELETE" });
    if (r.ok) {
      setCacheBust(Date.now());
      notifyChange("");
    } else {
      setError("Kunde inte ta bort loggan.");
    }
  }

  const hasLogo = Boolean(logoPath);

  return (
    <Card className="p-5">
      <h3 className="mb-4 text-sm font-semibold text-content">Logga</h3>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
        {/* Preview */}
        <div className="flex h-24 w-40 shrink-0 items-center justify-center rounded-lg border-2 border-dashed border-border bg-surface-muted">
          {hasLogo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={`/api/logo?v=${cacheBust}`}
              alt="Företagslogga"
              className="max-h-20 max-w-[9rem] object-contain"
            />
          ) : (
            <span className="text-xs text-content-secondary">Ingen logga</span>
          )}
        </div>

        {/* Controls */}
        <div className="flex flex-col gap-2">
          <label
            htmlFor="logo-file-input"
            className="inline-flex cursor-pointer items-center rounded-lg border-2 border-border bg-surface px-3 py-2 text-sm font-medium text-content hover:border-content transition-colors"
          >
            {uploading ? "Laddar upp…" : hasLogo ? "Byt logga" : "Välj bild"}
            <input
              id="logo-file-input"
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/svg+xml"
              className="sr-only"
              disabled={uploading}
              onChange={handleFileChange}
            />
          </label>

          {hasLogo && (
            <button
              type="button"
              onClick={handleRemove}
              className="rounded-lg border-2 border-border bg-surface px-3 py-2 text-sm font-medium text-red-600 hover:border-red-300 transition-colors"
            >
              Ta bort logga
            </button>
          )}

          <p className="text-xs text-content-secondary">
            Loggan visas tillsammans med företagsnamnet på fakturor och rapporter.
          </p>
          {error && <p className="text-xs text-red-600">{error}</p>}
        </div>
      </div>
    </Card>
  );
}

function SettingsGroup({
  heading,
  fields,
  settings,
  onChange,
}: {
  heading: string;
  fields: FieldDef[];
  settings: Settings;
  onChange: (key: string, value: string) => void;
}) {
  return (
    <Card className="p-5">
      <h3 className="mb-4 text-sm font-semibold text-content">{heading}</h3>
      <div className="grid gap-4 sm:grid-cols-2">
        {fields.map((f) => (
          <div key={f.key}>
            <label htmlFor={f.key} className={labelCls}>
              {f.label}
            </label>
            {f.type === "select" ? (
              <select
                id={f.key}
                value={settings[f.key] ?? ""}
                onChange={(e) => onChange(f.key, e.target.value)}
                className={inputCls}
              >
                <option value="" disabled>
                  Välj…
                </option>
                {f.options!.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            ) : (
              <input
                id={f.key}
                type={f.type}
                value={settings[f.key] ?? ""}
                onChange={(e) => onChange(f.key, e.target.value)}
                className={inputCls}
              />
            )}
          </div>
        ))}
      </div>
    </Card>
  );
}

export default function InstallningarPage() {
  const [settings, setSettings] = useState<Settings>({});
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch("/api/settings")
      .then((r) => r.json())
      .then((d) => setSettings(d.settings ?? {}));
  }, []);

  function handleChange(key: string, value: string) {
    setSettings((prev) => ({ ...prev, [key]: value }));
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const r = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ settings }),
      });
      if (r.ok) {
        const d = await r.json();
        setSettings(d.settings ?? settings);
        setSaved(true);
        setTimeout(() => setSaved(false), 3000);
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="Inställningar"
        description="Företagsuppgifter, moms och bokföringsval — sparas lokalt."
      />

      <LogoUpload
        logoPath={settings.logo_path ?? ""}
        onLogoChange={(p) => setSettings((s) => ({ ...s, logo_path: p }))}
      />

      <form onSubmit={handleSave} className="space-y-5">
        <SettingsGroup
          heading="Företag"
          fields={COMPANY_FIELDS}
          settings={settings}
          onChange={handleChange}
        />
        <SettingsGroup
          heading="Moms"
          fields={VAT_FIELDS}
          settings={settings}
          onChange={handleChange}
        />
        <SettingsGroup
          heading="Bokföring"
          fields={ACCOUNTING_FIELDS}
          settings={settings}
          onChange={handleChange}
        />
        <SettingsGroup
          heading="Kontakt"
          fields={CONTACT_FIELDS}
          settings={settings}
          onChange={handleChange}
        />
        <SettingsGroup
          heading="Faktura"
          fields={INVOICE_FIELDS}
          settings={settings}
          onChange={handleChange}
        />

        {/* Footer */}
        <div className="flex items-center gap-4">
          <PrimaryButton type="submit" disabled={saving}>
            {saving ? "Sparar…" : "Spara"}
          </PrimaryButton>
          {saved && (
            <span className="text-sm font-medium text-positive">Sparat ✓</span>
          )}
        </div>
      </form>
    </div>
  );
}
