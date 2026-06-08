"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV } from "@/lib/nav";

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
    <div className="min-h-screen bg-white text-black">
      {/* Sidebar */}
      <aside className="fixed inset-y-0 left-0 flex w-60 flex-col border-r border-gray-50 bg-white">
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
              <p className="px-3 pb-1.5 pt-2 text-[11px] font-medium uppercase tracking-wider text-gray-400">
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
                            ? "border-black bg-gray-50 font-medium text-black"
                            : "border-transparent text-content-secondary hover:bg-gray-50 hover:text-black"
                        }`}
                      >
                        <Icon size={20} className={on ? "text-black" : "text-gray-500 group-hover:text-black"} />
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
        <header className="sticky top-0 z-10 flex h-14 items-center justify-between border-b border-gray-50 bg-white/90 px-6 backdrop-blur">
          <h1 className="text-[15px] font-semibold tracking-tight">{current?.label ?? "Duudin"}</h1>
          <span className="rounded-full bg-gray-50 px-2.5 py-1 text-xs text-content-tertiary">
            Testdata · local-first
          </span>
        </header>
        <main className="flex-1 bg-gray-50 p-6">{children}</main>
      </div>
    </div>
  );
}
