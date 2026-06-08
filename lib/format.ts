import type { PaymentMethod } from "./types";

export const eur = (n: number) =>
  new Intl.NumberFormat("sv-FI", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(n ?? 0) + " €";

export const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  private_card: "Privat kort",
  company_card: "Företagskort",
  cash: "Kontant",
  bank: "Bank",
  unknown: "Okänt",
};
