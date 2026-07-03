"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Account, VoucherProposal, SavedVoucher, PaymentExtraction } from "@/lib/types";
import type { RawFile, PendingVoucher, PendingPayment } from "@/lib/inbox";
import type { Invoice } from "@/lib/invoices";
import ReceiptDropzone from "@/components/ReceiptDropzone";
import VoucherProposalCard from "@/components/VoucherProposalCard";
import PaymentReviewCard from "@/components/PaymentReviewCard";
import VoucherList from "@/components/VoucherList";
import { PageHeader, Card, PrimaryButton } from "@/components/ui";

type OpenInvoice = Invoice & { totals: { gross: number } };

interface ProcessSummary {
  processed: number;
  booked: number;
  queued: number;
  paid: number;
  paymentsQueued: number;
  paymentsDuplicate: number;
  threshold: number;
  errors: { file: string; error: string }[];
}

export default function KvittonPage() {
  // Live AI flow
  const [proposal, setProposal] = useState<VoucherProposal | null>(null);
  const [livePayment, setLivePayment] = useState<PendingPayment | null>(null);
  const [filename, setFilename] = useState<string | undefined>();
  const [receiptFile, setReceiptFile] = useState<string | undefined>();
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Inbox ("högen") + review queue
  const [rawFiles, setRawFiles] = useState<RawFile[]>([]);
  const [rawUploading, setRawUploading] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [summary, setSummary] = useState<ProcessSummary | null>(null);
  const [pending, setPending] = useState<PendingVoucher[]>([]);
  const [pendingPayments, setPendingPayments] = useState<PendingPayment[]>([]);
  const [openInvoices, setOpenInvoices] = useState<OpenInvoice[]>([]);

  const [vouchers, setVouchers] = useState<SavedVoucher[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);

  const loadVouchers = useCallback(async () => {
    const d = await fetch("/api/vouchers").then((r) => r.json());
    setVouchers(d.vouchers ?? []);
  }, []);
  const loadRaw = useCallback(async () => {
    const d = await fetch("/api/raw").then((r) => r.json());
    setRawFiles(d.files ?? []);
  }, []);
  const loadPending = useCallback(async () => {
    const d = await fetch("/api/pending").then((r) => r.json());
    setPending(d.pending ?? []);
  }, []);
  const loadPendingPayments = useCallback(async () => {
    const d = await fetch("/api/pending-payments").then((r) => r.json());
    setPendingPayments(d.payments ?? []);
  }, []);
  const loadInvoices = useCallback(async () => {
    const d = await fetch("/api/invoices").then((r) => r.json());
    setOpenInvoices((d.invoices ?? []).filter((i: OpenInvoice) => i.status === "sent"));
  }, []);

  useEffect(() => {
    loadVouchers();
    loadRaw();
    loadPending();
    loadPendingPayments();
    loadInvoices();
    fetch("/api/accounts")
      .then((r) => r.json())
      .then((d) => setAccounts(d.accounts ?? []));
  }, [loadVouchers, loadRaw, loadPending, loadPendingPayments, loadInvoices]);

  // ── Live AI dropzone ──────────────────────────────────────────────────
  const handleFile = useCallback(
    async (file: File) => {
      setError(null);
      setProposal(null);
      setLivePayment(null);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl(file.type.startsWith("image/") ? URL.createObjectURL(file) : null);
      setFilename(file.name);
      setLoading(true);
      try {
        const fd = new FormData();
        fd.append("file", file);
        const r = await fetch("/api/receipts", { method: "POST", body: fd });
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || "Något gick fel vid avläsningen.");
        setReceiptFile(d.receiptFile as string | undefined);
        if (d.kind === "payment") {
          // A payment confirmation — show an inline confirm card (reuse the review card).
          const p = d.payment as PaymentExtraction;
          setLivePayment({
            id: -1,
            raw_filename: (d.filename as string) ?? file.name,
            receipt_file: (d.receiptFile as string) ?? null,
            reference: p.reference,
            amount: p.amount,
            payer: p.payer ?? null,
            paid_date: p.paid_date ?? null,
            confidence: p.confidence,
            matched_invoice_id: (d.matched_invoice_id as number) ?? null,
            reason: d.reason,
            notes: p.notes ?? null,
            created_at: "",
          });
        } else {
          setProposal(d.proposal as VoucherProposal);
        }
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setLoading(false);
      }
    },
    [previewUrl],
  );

  // Confirm a payment detected in the live dropzone → mark the chosen invoice paid.
  // The stored screenshot follows along and is attached to the settlement voucher.
  const confirmLivePayment = useCallback(
    async (invoiceId: number, paidDate: string) => {
      const r = await fetch(`/api/invoices/${invoiceId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "pay", paid_date: paidDate, receipt_file: livePayment?.receipt_file ?? receiptFile }),
      });
      if (r.ok) {
        setLivePayment(null);
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        setPreviewUrl(null);
        await Promise.all([loadVouchers(), loadInvoices()]);
      } else {
        const d = await r.json().catch(() => ({}));
        setError(d.error || "Kunde inte markera fakturan som betald.");
      }
    },
    [previewUrl, loadVouchers, loadInvoices, livePayment, receiptFile],
  );

  const handleApprove = useCallback(
    async (p: VoucherProposal) => {
      const r = await fetch("/api/vouchers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ proposal: p, filename, receiptFile }),
      });
      if (r.ok) {
        setProposal(null);
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        setPreviewUrl(null);
        await loadVouchers();
      }
    },
    [filename, receiptFile, previewUrl, loadVouchers],
  );

  // ── Inbox: drop to "högen" (no AI) ────────────────────────────────────
  const handleRawDrop = useCallback(
    async (file: File) => {
      setRawUploading(true);
      try {
        const fd = new FormData();
        fd.append("file", file);
        await fetch("/api/raw", { method: "POST", body: fd });
        await loadRaw();
      } finally {
        setRawUploading(false);
      }
    },
    [loadRaw],
  );

  async function discardRaw(name: string) {
    await fetch(`/api/raw?file=${encodeURIComponent(name)}`, { method: "DELETE" });
    loadRaw();
  }

  async function processHög() {
    setProcessing(true);
    setSummary(null);
    try {
      const d = (await fetch("/api/raw/process", { method: "POST" }).then((r) => r.json())) as ProcessSummary;
      setSummary(d);
      await Promise.all([loadRaw(), loadPending(), loadPendingPayments(), loadInvoices(), loadVouchers()]);
    } finally {
      setProcessing(false);
    }
  }

  // Re-run the LIVE proposal with extra owner context (the file is already stored).
  const rerunLive = useCallback(
    async (context: string) => {
      if (!receiptFile) return;
      setError(null);
      const r = await fetch("/api/receipts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ receiptFile, context }),
      });
      const d = await r.json();
      if (!r.ok) {
        setError(d.error || "Omkörningen misslyckades.");
        return;
      }
      if (d.kind === "voucher") setProposal(d.proposal as VoucherProposal);
      else setError("AI:n tolkar nu dokumentet som en betalningsbekräftelse — släpp bilden i \"Bokför nu\" igen för betalningsflödet.");
    },
    [receiptFile],
  );

  // ── Review queue actions ──────────────────────────────────────────────
  async function approvePending(id: number, p: VoucherProposal) {
    const r = await fetch(`/api/pending/${id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ proposal: p }),
    });
    if (r.ok) {
      await Promise.all([loadPending(), loadVouchers()]);
    }
  }
  async function rejectPending(id: number) {
    await fetch(`/api/pending/${id}`, { method: "DELETE" });
    loadPending();
  }
  // Re-run a QUEUED proposal with extra owner context — all attached documents are
  // sent to the AI in one call, and the updated proposal lands back in the queue.
  async function rerunPending(id: number, context: string) {
    const r = await fetch(`/api/pending/${id}/rerun`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ context }),
    });
    if (r.ok) await loadPending();
    else {
      const d = await r.json().catch(() => ({}));
      setError(d.error || "Omkörningen misslyckades.");
    }
  }

  // ── Payment review queue actions ──────────────────────────────────────
  async function confirmPayment(id: number, invoiceId: number, paidDate: string) {
    const r = await fetch(`/api/pending-payments/${id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ invoice_id: invoiceId, paid_date: paidDate }),
    });
    if (r.ok) {
      await Promise.all([loadPendingPayments(), loadInvoices(), loadVouchers()]);
    }
  }
  async function dismissPayment(id: number) {
    await fetch(`/api/pending-payments/${id}`, { method: "DELETE" });
    loadPendingPayments();
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Kvitton"
        description="Bokför direkt med AI, eller lägg i högen och låt Claude köra allt på en gång senare."
      />

      {/* Two dropzones */}
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <p className="mb-1.5 px-1 text-xs font-semibold uppercase tracking-wide text-content-tertiary">
            Bokför nu (AI)
          </p>
          <ReceiptDropzone
            onFile={handleFile}
            loading={loading}
            title="Släpp ett kvitto eller en betalning"
            subtitle="bild eller PDF — AI:n känner igen vilket"
          />
        </div>
        <div>
          <p className="mb-1.5 px-1 text-xs font-semibold uppercase tracking-wide text-content-tertiary">
            Lägg i högen
          </p>
          <ReceiptDropzone
            onFile={handleRawDrop}
            loading={rawUploading}
            title="Lägg i högen — bokförs senare"
            subtitle="ingen AI nu, sparas direkt"
            loadingText="Sparar i högen…"
          />
        </div>
      </div>

      {error ? (
        <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
      ) : null}

      {/* Live AI proposal */}
      {proposal ? (
        <VoucherProposalCard
          proposal={proposal}
          previewUrl={previewUrl}
          accounts={accounts}
          onApprove={handleApprove}
          onDiscard={() => {
            setProposal(null);
            if (previewUrl) URL.revokeObjectURL(previewUrl);
            setPreviewUrl(null);
          }}
          onRerun={receiptFile ? rerunLive : undefined}
        />
      ) : null}

      {/* Live payment confirmation — when "Bokför nu" detects a paid-invoice screenshot */}
      {livePayment ? (
        <PaymentReviewCard
          payment={livePayment}
          invoices={openInvoices}
          onConfirm={(invoiceId, paidDate) => confirmLivePayment(invoiceId, paidDate)}
          onDismiss={() => {
            setLivePayment(null);
            if (previewUrl) URL.revokeObjectURL(previewUrl);
            setPreviewUrl(null);
          }}
        />
      ) : null}

      {/* Högen */}
      <Card className="p-5">
        <div className="mb-4 flex items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-content">
              Högen{rawFiles.length > 0 ? ` · ${rawFiles.length} kvitton` : ""}
            </h3>
            <p className="mt-0.5 text-xs text-content-tertiary">
              Bokför ≥ 80 % säkra automatiskt; osäkra hamnar i granskningskön.
            </p>
          </div>
          <PrimaryButton onClick={processHög} disabled={processing || rawFiles.length === 0}>
            {processing ? "Bokför högen…" : "Bokför högen"}
          </PrimaryButton>
        </div>

        {summary ? (
          <div className="mb-4 rounded-lg border border-[#CFE8D8] bg-[#EAF6ED] px-4 py-3 text-sm text-[#0E8345]">
            {summary.booked} bokförda automatiskt · {summary.queued} till granskning
            {summary.paid ? ` · ${summary.paid} faktura${summary.paid === 1 ? "" : "or"} betald` : ""}
            {summary.paymentsQueued ? ` · ${summary.paymentsQueued} betalning${summary.paymentsQueued === 1 ? "" : "ar"} att granska` : ""}
            {summary.paymentsDuplicate ? ` · ${summary.paymentsDuplicate} dubblett${summary.paymentsDuplicate === 1 ? "" : "er"} hoppades över` : ""}
            {summary.errors.length ? ` · ${summary.errors.length} fel` : ""} (av {summary.processed}).
          </div>
        ) : null}

        {rawFiles.length === 0 ? (
          <p className="py-6 text-center text-sm text-content-tertiary">Högen är tom.</p>
        ) : (
          <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6">
            {rawFiles.map((f) => (
              <div key={f.name} className="group relative">
                {f.ext === "pdf" ? (
                  <div className="flex h-24 items-center justify-center rounded-lg border border-border bg-surface-muted text-xs text-content-tertiary">
                    PDF
                  </div>
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={`/api/raw-file?file=${encodeURIComponent(f.name)}`}
                    alt="Kvitto i högen"
                    className="h-24 w-full rounded-lg border border-border object-cover"
                  />
                )}
                <button
                  type="button"
                  onClick={() => discardRaw(f.name)}
                  title="Ta bort ur högen"
                  className="absolute right-1 top-1 hidden h-6 w-6 items-center justify-center rounded-full bg-content text-surface group-hover:flex"
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Granskningskö */}
      {pending.length > 0 ? (
        <section className="space-y-4">
          <h3 className="px-1 text-sm font-semibold text-content">
            Granskningskö · {pending.length} — osäkra, godkänn manuellt
          </h3>
          {pending.map((p) => (
            <div key={p.id} className="space-y-1.5">
              <p className="px-1 text-xs text-content-tertiary">
                Säkerhet {Math.round((p.confidence ?? 0) * 100)} %
                {p.documents.length > 1 ? ` · ${p.documents.length} dokument` : ""}
              </p>
              <VoucherProposalCard
                proposal={p.proposal}
                previewUrl={p.receipt_file ? `/api/receipt-image?file=${encodeURIComponent(p.receipt_file)}` : null}
                previewUrls={p.documents.map((d) => `/api/receipt-image?file=${encodeURIComponent(d.stored_filename)}`)}
                priorContext={p.user_context}
                accounts={accounts}
                onApprove={(prop) => approvePending(p.id, prop)}
                onDiscard={() => rejectPending(p.id)}
                onRerun={(ctx) => rerunPending(p.id, ctx)}
                attachSlot={
                  <AttachControls
                    pendingId={p.id}
                    rawFiles={rawFiles}
                    onDone={async () => {
                      await Promise.all([loadPending(), loadRaw()]);
                    }}
                  />
                }
              />
            </div>
          ))}
        </section>
      ) : null}

      {/* Betalningar att granska */}
      {pendingPayments.length > 0 ? (
        <section className="space-y-4">
          <h3 className="px-1 text-sm font-semibold text-content">
            Betalningar att granska · {pendingPayments.length} — bekräfta vilken faktura som betalats
          </h3>
          {pendingPayments.map((p) => (
            <PaymentReviewCard
              key={p.id}
              payment={p}
              invoices={openInvoices}
              onConfirm={(invoiceId, paidDate) => confirmPayment(p.id, invoiceId, paidDate)}
              onDismiss={() => dismissPayment(p.id)}
            />
          ))}
        </section>
      ) : null}

      {/* Senast bokfört */}
      <section className="space-y-3">
        <h3 className="px-1 text-sm font-semibold text-content-secondary">Senast bokfört</h3>
        <VoucherList vouchers={vouchers.slice(0, 8)} />
      </section>
    </div>
  );
}

// Attach one more document (the payment screenshot, another crop of the invoice…)
// to a queued proposal — same bookkeeping event, so it must NOT become its own
// booking. Upload a file, or consume one waiting in the hög.
function AttachControls({
  pendingId,
  rawFiles,
  onDone,
}: {
  pendingId: number;
  rawFiles: RawFile[];
  onDone: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  async function uploadFile(f: File) {
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("file", f);
      await fetch(`/api/pending/${pendingId}/attach`, { method: "POST", body: fd });
      await onDone();
    } finally {
      setBusy(false);
    }
  }
  async function attachRaw(name: string) {
    setBusy(true);
    try {
      await fetch(`/api/pending/${pendingId}/attach`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rawName: name }),
      });
      await onDone();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        disabled={busy}
        onClick={() => fileRef.current?.click()}
        className="rounded-lg border border-border px-2.5 py-1 text-xs font-medium text-content-secondary transition hover:bg-surface-muted disabled:opacity-40"
      >
        {busy ? "Bifogar…" : "+ Bifoga dokument"}
      </button>
      <input
        ref={fileRef}
        type="file"
        className="hidden"
        accept="image/*,application/pdf"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) uploadFile(f);
          e.target.value = "";
        }}
      />
      {rawFiles.length > 0 ? (
        <select
          disabled={busy}
          defaultValue=""
          onChange={(e) => {
            if (e.target.value) attachRaw(e.target.value);
            e.target.value = "";
          }}
          className="rounded-lg border border-border bg-surface px-2 py-1 text-xs text-content-secondary disabled:opacity-40"
        >
          <option value="" disabled>
            …från högen
          </option>
          {rawFiles.map((f) => (
            <option key={f.name} value={f.name}>
              {f.name}
            </option>
          ))}
        </select>
      ) : null}
    </div>
  );
}
