"use client";

import { useState } from "react";
import type { PendingPayment } from "@/lib/inbox";
import type { Invoice } from "@/lib/invoices";
import { Card, PrimaryButton } from "@/components/ui";

type OpenInvoice = Invoice & { totals: { gross: number } };

const REASON_TEXT: Record<PendingPayment["reason"], string> = {
  match: "Matchar fakturan — bekräfta",
  "amount-match": "Referensen matchar ingen faktura, men beloppet matchar — bekräfta",
  "amount-mismatch": "Beloppet avviker från fakturan",
  "no-match": "Ingen öppen faktura matchar referensen",
  "low-confidence": "Osäker avläsning — bekräfta",
};

const REASON_STYLE: Record<PendingPayment["reason"], string> = {
  match: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300",
  "amount-match": "bg-sky-100 text-sky-800 dark:bg-sky-500/15 dark:text-sky-300",
  "amount-mismatch": "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300",
  "no-match": "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300",
  "low-confidence": "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300",
};

const money = (n: number) => `${n.toFixed(2).replace(".", ",")} €`;

export default function PaymentReviewCard({
  payment,
  invoices,
  onConfirm,
  onDismiss,
}: {
  payment: PendingPayment;
  invoices: OpenInvoice[];
  onConfirm: (invoiceId: number, paidDate: string) => void;
  onDismiss: () => void;
}) {
  const open = invoices.filter((i) => i.status === "sent");
  const [invoiceId, setInvoiceId] = useState<number | "">(payment.matched_invoice_id ?? "");
  const [paidDate, setPaidDate] = useState(payment.paid_date ?? new Date().toISOString().slice(0, 10));

  const chosen = open.find((i) => i.id === invoiceId);

  return (
    <Card className="p-4">
      <div className="flex gap-4">
        {payment.receipt_file ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={`/api/receipt-image?file=${encodeURIComponent(payment.receipt_file)}`}
            alt="Betalningsbekräftelse"
            className="h-28 w-24 shrink-0 rounded-lg border border-border object-cover"
          />
        ) : null}

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${REASON_STYLE[payment.reason]}`}>
              {REASON_TEXT[payment.reason]}
            </span>
            <span className="text-xs text-content-tertiary">Säkerhet {Math.round(payment.confidence * 100)} %</span>
          </div>

          <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-4">
            <div>
              <p className="text-xs text-content-tertiary">Betalare</p>
              <p className="truncate text-content">{payment.payer || "—"}</p>
            </div>
            <div>
              <p className="text-xs text-content-tertiary">Referens</p>
              <p className="text-content">{payment.reference || "—"}</p>
            </div>
            <div>
              <p className="text-xs text-content-tertiary">Belopp</p>
              <p className="text-content">{money(payment.amount)}</p>
            </div>
            <div>
              <p className="text-xs text-content-tertiary">Betaldatum</p>
              <input
                type="date"
                value={paidDate}
                onChange={(e) => setPaidDate(e.target.value)}
                className="w-full rounded border border-border bg-surface px-1.5 py-0.5 text-sm text-content"
              />
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-end gap-3">
            <label className="flex-1">
              <span className="mb-1 block text-xs text-content-tertiary">Markera som betald för faktura</span>
              <select
                value={invoiceId}
                onChange={(e) => setInvoiceId(e.target.value ? Number(e.target.value) : "")}
                className="w-full rounded-lg border border-border bg-surface px-2.5 py-2 text-sm text-content"
              >
                <option value="">Välj faktura…</option>
                {open.map((i) => (
                  <option key={i.id} value={i.id}>
                    #{i.number} — {i.customer_name} ({money(i.totals.gross)})
                  </option>
                ))}
              </select>
            </label>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={onDismiss}
                className="rounded-lg border border-border px-3 py-2 text-sm text-content-secondary hover:bg-surface-muted"
              >
                Avfärda
              </button>
              <PrimaryButton onClick={() => invoiceId && onConfirm(Number(invoiceId), paidDate)} disabled={!invoiceId}>
                Markera betald
              </PrimaryButton>
            </div>
          </div>

          {chosen && Math.abs(chosen.totals.gross - payment.amount) > 0.01 ? (
            <p className="mt-2 text-xs text-amber-700 dark:text-amber-400">
              Obs: betalt {money(payment.amount)} men fakturan är {money(chosen.totals.gross)}.
            </p>
          ) : null}
        </div>
      </div>
    </Card>
  );
}
