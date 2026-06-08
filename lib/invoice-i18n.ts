// Invoice localization — Finnish / Swedish / English.
// A Duudin invoice is rendered in the recipient's language: Finnish clients get a
// Finnish invoice (Lasku), Swedish-speaking clients a Swedish one (Faktura),
// English-speaking clients an English one (Invoice). The app UI itself stays
// Swedish — only the printable invoice and its bank-transfer (tilisiirto) block
// switch language. Terminology follows Finnish invoicing / accounting convention.

export type InvoiceLang = "fi" | "sv" | "en";

export const INVOICE_LANGS: { value: InvoiceLang; label: string }[] = [
  { value: "fi", label: "Finska (Lasku)" },
  { value: "sv", label: "Svenska (Faktura)" },
  { value: "en", label: "Engelska (Invoice)" },
];

export interface InvoiceStrings {
  docTitle: string;
  invoiceNumber: string;
  invoiceDate: string;
  deliveryDate: string;
  dueDate: string;
  customerBusinessId: string;
  penaltyInterest: string;
  complaintPeriod: string;
  days: string;
  billedTo: string;
  // line table
  description: string;
  quantity: string;
  unit: string;
  unitPrice: string;
  net: string; // veroton (per line)
  vatRate: string; // ALV %
  vatAmount: string; // vero
  lineTotal: string; // yhteensä (incl. VAT)
  // totals
  subtotalNet: string;
  vatTotal: string;
  totalDue: string;
  // VAT breakdown table
  vatBreakdownTitle: string;
  colNet: string; // Veroton
  colVat: string; // Vero
  colGross: string; // Verollinen
  // sender meta
  homepage: string;
  email: string;
  domicile: string;
  businessId: string;
  vatId: string;
  // tilisiirto / giro
  giroTitle: string;
  virtualBarcode: string;
  bank: string;
  recipientAccount: string;
  recipient: string;
  payer: string;
  signature: string;
  fromAccount: string;
  reference: string;
  euro: string;
  amount: string;
  total: string;
  iban: string;
  bic: string;
  payInfoNote: string;
  notesLabel: string;
}

const STRINGS: Record<InvoiceLang, InvoiceStrings> = {
  fi: {
    docTitle: "Lasku",
    invoiceNumber: "Laskun numero",
    invoiceDate: "Laskun päivämäärä",
    deliveryDate: "Toimituspäivämäärä",
    dueDate: "Eräpäivä",
    customerBusinessId: "Asiakkaan Y-tunnus",
    penaltyInterest: "Viivästyskorko",
    complaintPeriod: "Huomautusaika",
    days: "päivää",
    billedTo: "Laskutusosoite",
    description: "Nimike",
    quantity: "Määrä",
    unit: "Yks.",
    unitPrice: "Hinta",
    net: "Veroton",
    vatRate: "ALV",
    vatAmount: "Vero",
    lineTotal: "Yhteensä",
    subtotalNet: "Veroton yhteensä",
    vatTotal: "ALV yhteensä",
    totalDue: "Maksettava yhteensä",
    vatBreakdownTitle: "Veroerittely",
    colNet: "Veroton",
    colVat: "Vero",
    colGross: "Verollinen",
    homepage: "Kotisivu",
    email: "Sähköposti",
    domicile: "Kotipaikka",
    businessId: "Y-tunnus",
    vatId: "ALV-tunnus",
    giroTitle: "Tilisiirto",
    virtualBarcode: "Virtuaaliviivakoodi",
    bank: "Pankki",
    recipientAccount: "Saajan tilinumero",
    recipient: "Saaja",
    payer: "Maksajan nimi ja osoite",
    signature: "Allekirjoitus",
    fromAccount: "Tililtä nro",
    reference: "Viitenumero",
    euro: "Euro",
    amount: "Summa",
    total: "Yhteensä",
    iban: "IBAN",
    bic: "BIC",
    payInfoNote:
      "Maksu välitetään saajalle maksujenvälityksen ehtojen mukaisesti ja vain maksajan ilmoittaman tilinumeron perusteella.",
    notesLabel: "Lisätiedot",
  },
  sv: {
    docTitle: "Faktura",
    invoiceNumber: "Fakturanummer",
    invoiceDate: "Fakturadatum",
    deliveryDate: "Leveransdatum",
    dueDate: "Förfallodag",
    customerBusinessId: "Kundens FO-nummer",
    penaltyInterest: "Dröjsmålsränta",
    complaintPeriod: "Anmärkningstid",
    days: "dagar",
    billedTo: "Faktureras till",
    description: "Beskrivning",
    quantity: "Antal",
    unit: "Enh.",
    unitPrice: "À-pris",
    net: "Netto",
    vatRate: "Moms",
    vatAmount: "Momsbel.",
    lineTotal: "Summa",
    subtotalNet: "Netto totalt",
    vatTotal: "Moms totalt",
    totalDue: "Att betala",
    vatBreakdownTitle: "Momsspecifikation",
    colNet: "Netto",
    colVat: "Moms",
    colGross: "Brutto",
    homepage: "Webbplats",
    email: "E-post",
    domicile: "Hemort",
    businessId: "FO-nummer",
    vatId: "Momsnummer",
    giroTitle: "Girering",
    virtualBarcode: "Virtuell streckkod",
    bank: "Bank",
    recipientAccount: "Mottagarens kontonummer",
    recipient: "Mottagare",
    payer: "Betalarens namn och adress",
    signature: "Underskrift",
    fromAccount: "Från konto nr",
    reference: "Referensnummer",
    euro: "Euro",
    amount: "Belopp",
    total: "Totalt",
    iban: "IBAN",
    bic: "BIC",
    payInfoNote:
      "Betalning förmedlas till mottagaren enligt villkoren för betalningsförmedling och endast till det kontonummer som betalaren angivit.",
    notesLabel: "Övriga uppgifter",
  },
  en: {
    docTitle: "Invoice",
    invoiceNumber: "Invoice number",
    invoiceDate: "Invoice date",
    deliveryDate: "Delivery date",
    dueDate: "Due date",
    customerBusinessId: "Customer business ID",
    penaltyInterest: "Penalty interest",
    complaintPeriod: "Period for complaints",
    days: "days",
    billedTo: "Bill to",
    description: "Description",
    quantity: "Qty",
    unit: "Unit",
    unitPrice: "Unit price",
    net: "Net",
    vatRate: "VAT",
    vatAmount: "VAT amt.",
    lineTotal: "Total",
    subtotalNet: "Subtotal (excl. VAT)",
    vatTotal: "VAT total",
    totalDue: "Total due",
    vatBreakdownTitle: "VAT breakdown",
    colNet: "Net",
    colVat: "VAT",
    colGross: "Gross",
    homepage: "Website",
    email: "Email",
    domicile: "Domicile",
    businessId: "Business ID",
    vatId: "VAT ID",
    giroTitle: "Bank transfer",
    virtualBarcode: "Virtual barcode",
    bank: "Bank",
    recipientAccount: "Beneficiary account",
    recipient: "Beneficiary",
    payer: "Payer name and address",
    signature: "Signature",
    fromAccount: "From account",
    reference: "Reference",
    euro: "Euro",
    amount: "Amount",
    total: "Total",
    iban: "IBAN",
    bic: "BIC",
    payInfoNote:
      "The payment is forwarded to the beneficiary under the terms of payment transmission and only on the basis of the account number provided by the payer.",
    notesLabel: "Additional information",
  },
};

export function invoiceStrings(lang: string | null | undefined): InvoiceStrings {
  return STRINGS[(lang as InvoiceLang) in STRINGS ? (lang as InvoiceLang) : "fi"];
}
