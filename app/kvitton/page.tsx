"use client";

import { useCallback, useEffect, useState } from "react";
import type { Account, VoucherProposal } from "@/lib/types";
import ReceiptDropzone from "@/components/ReceiptDropzone";
import VoucherProposalCard from "@/components/VoucherProposalCard";
import VoucherList from "@/components/VoucherList";
import { PageHeader } from "@/components/ui";
import type { SavedVoucher } from "@/lib/types";

export default function KvittonPage() {
  const [proposal, setProposal] = useState<VoucherProposal | null>(null);
  const [filename, setFilename] = useState<string | undefined>();
  const [receiptFile, setReceiptFile] = useState<string | undefined>();
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [vouchers, setVouchers] = useState<SavedVoucher[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);

  const loadVouchers = useCallback(async () => {
    const r = await fetch("/api/vouchers");
    const d = await r.json();
    setVouchers(d.vouchers ?? []);
  }, []);

  useEffect(() => {
    loadVouchers();
    fetch("/api/accounts")
      .then((r) => r.json())
      .then((d) => setAccounts(d.accounts ?? []));
  }, [loadVouchers]);

  const handleFile = useCallback(
    async (file: File) => {
      setError(null);
      setProposal(null);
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
        setProposal(d.proposal as VoucherProposal);
        setReceiptFile(d.receiptFile as string | undefined);
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setLoading(false);
      }
    },
    [previewUrl],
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

  return (
    <div>
      <PageHeader title="Kvitton" description="Släpp ett kvitto — Claude läser det och föreslår en färdig kontering." />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="space-y-5">
          {!proposal ? <ReceiptDropzone onFile={handleFile} loading={loading} /> : null}
          {error ? (
            <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
          ) : null}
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
            />
          ) : null}
        </div>

        <div className="space-y-3">
          <h3 className="px-1 text-sm font-semibold text-content-secondary">Senast bokfört</h3>
          <VoucherList vouchers={vouchers.slice(0, 8)} />
        </div>
      </div>
    </div>
  );
}
