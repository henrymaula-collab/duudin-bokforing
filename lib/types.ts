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

export interface SavedVoucher extends VoucherProposal {
  id: number;
  created_at: string;
  receipt_filename?: string | null;
  receipt_path?: string | null; // stored receipt image filename in data/receipts/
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
