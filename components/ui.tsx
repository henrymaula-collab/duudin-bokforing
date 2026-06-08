// Shared Base-styled UI primitives. Keep pages consistent — reuse these.
// Surfaces use semantic theme tokens (bg-surface / border-border / text-content)
// so they flip automatically in dark mode.
import type { ReactNode } from "react";

export function PageHeader({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-6 flex items-start justify-between gap-4">
      <div>
        <h2 className="font-display text-[22px] font-semibold tracking-tight text-content">{title}</h2>
        {description ? <p className="mt-0.5 text-sm text-content-tertiary">{description}</p> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-lg border border-border bg-surface ${className}`}>{children}</div>;
}

export function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <Card className="p-5">
      <p className="text-xs font-medium uppercase tracking-wide text-content-tertiary">{label}</p>
      <p className="tnum mt-1.5 text-2xl font-semibold tracking-tight text-content">{value}</p>
      {sub ? <p className="mt-0.5 text-xs text-content-tertiary">{sub}</p> : null}
    </Card>
  );
}

export function PrimaryButton({
  children,
  onClick,
  href,
  type = "button",
  disabled,
}: {
  children: ReactNode;
  onClick?: () => void;
  href?: string;
  type?: "button" | "submit";
  disabled?: boolean;
}) {
  const cls =
    "inline-flex items-center justify-center gap-2 rounded-lg bg-content px-4 py-2 text-sm font-medium text-surface transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40";
  if (href)
    return (
      <a href={href} className={cls}>
        {children}
      </a>
    );
  return (
    <button type={type} onClick={onClick} disabled={disabled} className={cls}>
      {children}
    </button>
  );
}

export function ComingSoon({ title }: { title: string }) {
  return (
    <div className="flex h-[60vh] flex-col items-center justify-center rounded-lg border border-dashed border-border bg-surface text-center">
      <p className="text-lg font-semibold text-content">{title}</p>
      <p className="mt-1 max-w-sm text-sm text-content-tertiary">
        Byggs härnäst — ovanpå samma lokala data och kontoplan.
      </p>
    </div>
  );
}
