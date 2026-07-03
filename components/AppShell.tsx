"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV } from "@/lib/nav";
import ThemeToggle from "@/components/ThemeToggle";

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const sections = Array.from(new Set(NAV.map((n) => n.section)));
  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));
  const current = NAV.find((n) => isActive(n.href));

  // Brand mark: show the uploaded logo if there is one, otherwise the company
  // name (the old black placeholder square is gone). Updates live when the logo
  // is changed/removed on the settings page (via the "duudin:logo-changed" event).
  const [logoPath, setLogoPath] = useState("");
  const [companyName, setCompanyName] = useState("Duudin");
  const [bust, setBust] = useState(0);

  // On app open: (1) pull any receipts sent to the Telegram bot down into the hög,
  // then (2) book — immediately if the bot just delivered new ones, otherwise via
  // the weekly auto-run gate (≥ 7 days since the last batch; replaces a launchd
  // cron, which macOS TCC blocks from reading data/ under ~/Documents). Shows a
  // notice if anything was booked/queued and tells pages to refresh via an event.
  const [inboxNotice, setInboxNotice] = useState<{
    booked: number;
    queued: number;
    paid: number;
    paymentsQueued: number;
    paymentsDuplicate: number;
  } | null>(null);
  const [backupNotice, setBackupNotice] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const post = (url: string) => fetch(url, { method: "POST" }).then((r) => r.json());

    (async () => {
      try {
        const sync = await post("/api/telegram/sync").catch(() => null);
        // Book now if the bot just delivered receipts; otherwise honour the weekly gate.
        const summary =
          sync && sync.pulled > 0
            ? await post("/api/raw/process")
            : await post("/api/raw/autorun").then((d) => (d?.ran ? d.summary : null));
        if (cancelled || !summary) return;
        const { booked = 0, queued = 0, paid = 0, paymentsQueued = 0, paymentsDuplicate = 0 } = summary;
        if (booked + queued + paid + paymentsQueued + paymentsDuplicate > 0) {
          setInboxNotice({ booked, queued, paid, paymentsQueued, paymentsDuplicate });
          window.dispatchEvent(new CustomEvent("duudin:inbox-processed"));
        }
      } catch {
        /* never block the UI on receipt syncing */
      }
    })();

    // Daily cloud backup (DB snapshot + new receipt images → Supabase Storage).
    // Fire-and-forget; throttled server-side to once per day.
    (async () => {
      try {
        const d = await post("/api/backup");
        if (cancelled || !d?.ran || !d.summary) return;
        const { uploadedImages = 0, dbUploaded = false } = d.summary;
        if (uploadedImages > 0 || dbUploaded) {
          setBackupNotice(
            `Säkerhetskopia klar — ${uploadedImages ? `${uploadedImages} ny${uploadedImages === 1 ? "" : "a"} bild${uploadedImages === 1 ? "" : "er"} + ` : ""}databas uppladdad.`,
          );
        }
      } catch {
        /* never block the UI on backups */
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const load = () =>
      fetch("/api/settings")
        .then((r) => r.json())
        .then((d) => {
          if (cancelled) return;
          const s = (d.settings ?? {}) as Record<string, string>;
          setLogoPath(s.logo_path ?? "");
          setCompanyName(s.company_name || "Duudin");
          setBust((b) => b + 1);
        })
        .catch(() => {});
    load();
    window.addEventListener("duudin:logo-changed", load);
    return () => {
      cancelled = true;
      window.removeEventListener("duudin:logo-changed", load);
    };
  }, []);

  return (
    <div className="min-h-screen bg-page text-content">
      {/* Sidebar */}
      <aside className="fixed inset-y-0 left-0 flex w-60 flex-col border-r border-border-subtle bg-surface">
        <div className="flex h-14 items-center px-5">
          {logoPath ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={`/api/logo?v=${bust}`}
              alt={companyName}
              className="h-7 w-auto max-w-[160px] object-contain"
            />
          ) : (
            <span className="font-display text-[17px] font-semibold tracking-tight">{companyName}</span>
          )}
        </div>
        <nav className="flex-1 overflow-y-auto px-3 py-2">
          {sections.map((section) => (
            <div key={section} className="mb-4">
              <p className="px-3 pb-1.5 pt-2 text-[11px] font-medium uppercase tracking-wider text-content-tertiary">
                {section}
              </p>
              <ul className="space-y-0.5">
                {NAV.filter((n) => n.section === section).map((n) => {
                  const on = isActive(n.href);
                  const Icon = n.Icon;
                  return (
                    <li key={n.href}>
                      <Link
                        href={n.href}
                        className={`group flex items-center gap-3 rounded-lg border-l-2 px-3 py-2 text-[14px] transition ${
                          on
                            ? "border-content bg-surface-muted font-medium text-content"
                            : "border-transparent text-content-secondary hover:bg-surface-muted hover:text-content"
                        }`}
                      >
                        <Icon size={20} className={on ? "text-content" : "text-content-tertiary group-hover:text-content"} />
                        {n.label}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>
      </aside>

      {/* Main column */}
      <div className="flex min-h-screen flex-col pl-60">
        <header className="sticky top-0 z-10 flex h-14 items-center justify-between border-b border-border-subtle bg-surface/90 px-6 backdrop-blur">
          <h1 className="text-[15px] font-semibold tracking-tight text-content">{current?.label ?? "Duudin"}</h1>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <span className="rounded-full bg-surface-muted px-2.5 py-1 text-xs text-content-tertiary">
              Testdata · local-first
            </span>
          </div>
        </header>
        <main className="flex-1 bg-page p-6">{children}</main>
      </div>

      {/* Daily backup notice */}
      {backupNotice && !inboxNotice && (
        <div className="fixed bottom-5 right-5 z-50 w-80 rounded-xl border border-border bg-surface p-4 shadow-lg">
          <div className="flex items-start justify-between gap-3">
            <p className="text-[13px] text-content-secondary">{backupNotice}</p>
            <button
              onClick={() => setBackupNotice(null)}
              aria-label="Stäng"
              className="-mr-1 -mt-1 rounded p-1 text-content-tertiary hover:bg-surface-muted hover:text-content"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* Weekly auto-run notice — shown when the hög was booked on open */}
      {inboxNotice && (
        <div className="fixed bottom-5 right-5 z-50 w-80 rounded-xl border border-border bg-surface p-4 shadow-lg">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[14px] font-semibold text-content">Högen behandlad</p>
              <p className="mt-0.5 text-[13px] text-content-secondary">
                {[
                  inboxNotice.booked ? `${inboxNotice.booked} kvitto${inboxNotice.booked === 1 ? "" : "n"} bokfört` : null,
                  inboxNotice.paid ? `${inboxNotice.paid} faktura${inboxNotice.paid === 1 ? "" : "or"} betald` : null,
                  inboxNotice.queued ? `${inboxNotice.queued} i kö` : null,
                  inboxNotice.paymentsQueued
                    ? `${inboxNotice.paymentsQueued} betalning${inboxNotice.paymentsQueued === 1 ? "" : "ar"} att granska`
                    : null,
                  inboxNotice.paymentsDuplicate
                    ? `${inboxNotice.paymentsDuplicate} dubblett${inboxNotice.paymentsDuplicate === 1 ? "" : "er"} hoppades över`
                    : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
                .
              </p>
              <Link
                href="/kvitton"
                onClick={() => setInboxNotice(null)}
                className="mt-2 inline-block text-[13px] font-medium text-accent hover:underline"
              >
                Öppna Kvitton →
              </Link>
            </div>
            <button
              onClick={() => setInboxNotice(null)}
              aria-label="Stäng"
              className="-mr-1 -mt-1 rounded p-1 text-content-tertiary hover:bg-surface-muted hover:text-content"
            >
              ✕
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
