// Core domain types for Duudin bookkeeping.
// Model mirrors the Finnish double-entry model lifted from Kitsas:
//   Voucher (Tosite) -> Entries (Vienti) with debit/credit, VAT per row.

export type AccountKind = "asset" | "liability" | "equity" | "income" | "expense";

export interface Account {
  number: number; // Liikekirjuri account number (authentic Finnish chart)
  name: string; // Finnish official name
  nameSv: string; // Swedish name (for Henry)
  kind: AccountKind;
  group: string; // UI grouping label
  vatDefault: number | null; // default VAT % (25.5 standard 2026), null = no VAT
}

export type PaymentMethod =
  | "private_card" // paid on a shareholder's personal card -> liability to shareholder
  | "company_card"
  | "cash"
  | "bank"
  | "unknown";

export interface VoucherEntry {
  account: number;
  account_name: string;
  debit: number; // EUR, 0 on a credit row
  credit: number; // EUR, 0 on a debit row
  vat_rate?: number | null; // VAT % applied to this row, if any
}

// What Claude proposes from a receipt image/PDF.
export interface VoucherProposal {
  date: string; // ISO YYYY-MM-DD
  counterparty: string; // seller / vendor
  counterparty_vat?: string | null; // seller Y-tunnus / VAT id
  description: string;
  total_gross: number; // total incl. VAT, EUR
  payment_method: PaymentMethod;
  confidence: number; // 0..1
  notes?: string | null; // caveats / assumptions for the bookkeeper
  entries: VoucherEntry[];
}

// What Claude extracts from a PAYMENT CONFIRMATION screenshot (a bank / payment-app
// notification that an invoice was paid). The reference (viitenumero) is the key that
// matches it deterministically to one of our open sales invoices.
export interface PaymentExtraction {
  reference: string; // viitenumero / viite as shown (digits; normalised before matching)
  amount: number; // paid amount, EUR
  payer?: string | null; // who paid (name on the transfer)
  paid_date?: string | null; // ISO date of the payment, if shown
  archive_code?: string | null; // bank archive id (arkistointitunnus / arkiveringskod) — unique per transaction
  confidence: number; // 0..1
  notes?: string | null;
}

// A document dropped in the hög is either a purchase receipt (→ book a voucher) or a
// payment confirmation for one of our invoices (→ mark it paid). Claude classifies it.
export type DocumentAnalysis =
  | { kind: "voucher"; voucher: VoucherProposal }
  | { kind: "payment"; payment: PaymentExtraction };

// One attached document (image/PDF) on a voucher. A single bookkeeping event can
// have SEVERAL — e.g. the purchase invoice AND the card-payment confirmation
// (industry standard: a tosite can hold many liitteet).
export interface VoucherDocument {
  id: number;
  stored_filename: string; // filename in data/receipts/
  original_filename?: string | null; // name it arrived with (upload / Telegram)
  description?: string | null; // user-provided caption/context for THIS document
  kind?: string | null; // "receipt" | "invoice" | "payment" | null
}

export interface SavedVoucher extends VoucherProposal {
  id: number;
  created_at: string;
  receipt_filename?: string | null;
  receipt_path?: string | null; // legacy single-image pointer (first document)
  documents?: VoucherDocument[]; // all attached documents
}

// App settings (company identity, VAT, defaults) — stored as key/value in SQLite.
export type Settings = Record<string, string>;

// Financial reports (computed from voucher entries).
export interface ReportLine {
  account: number;
  name: string;
  nameSv: string;
  amount: number;
}
export interface ReportGroup {
  group: string;
  lines: ReportLine[];
  total: number;
}
export interface Reports {
  incomeStatement: { groups: ReportGroup[]; result: number };
  balanceSheet: {
    assets: ReportGroup[];
    assetsTotal: number;
    liabilitiesEquity: ReportGroup[];
    liabilitiesEquityTotal: number;
    result: number;
    balanced: boolean;
  };
  hasData: boolean;
}
