// The bookkeeping engine: a receipt image/PDF -> a balanced Finnish voucher.
// This is where the accounting RULES live. Claude (claude-opus-4-8) reads the
// document with vision, applies these rules against Duudin's chart, and returns
// a structured voucher via a forced tool call (robust structured output).

import Anthropic from "@anthropic-ai/sdk";
import { chartForPrompt, STANDARD_VAT } from "./chart";
import type { VoucherProposal, PaymentExtraction, DocumentAnalysis } from "./types";

// Reads ANTHROPIC_API_KEY from the environment (present in Henry's shell).
const client = new Anthropic();

const SYSTEM = `You are a meticulous Finnish bookkeeper (kirjanpitäjä) for **Duudin AB**, a Finnish limited company (osakeyhtiö) that builds websites for clients.

You receive an image or PDF of a single receipt or purchase invoice. Read it carefully and produce a correct double-entry bookkeeping voucher (tosite) using Finnish accounting rules, then call the \`record_voucher\` tool.

## Chart of accounts — use ONLY these account numbers
${chartForPrompt()}

## Rules
- Amounts in EUR. Read the total (incl. VAT), the net, and the VAT amount from the receipt. The current Finnish standard VAT rate is ${STANDARD_VAT}% (raised from 24% on 1.9.2024); receipts may also show 14% or 10%.
- Double entry: total debits MUST equal total credits. Build \`entries\` so they balance to the cent.
- Deductible input VAT: if the purchase serves the business, debit **1763 Arvonlisäverosaamiset** for the VAT amount. VAT deductibility follows the business purpose — it is NOT affected by who paid.
- The payment method decides the COUNTER-account (the credit side), never the VAT:
  - private_card → credit **2941 Velat osakkaille** (the company owes the shareholder who paid privately)
  - company_card → credit **2949 Muut lyhytaikaiset velat**
  - bank → credit **1910 Pankkitili 1**
  - cash → credit **1900 Käteisvarat**
  - unknown → make your best guess and lower confidence
- Small acquisitions (under ~1200 € per item) are expensed directly (pienhankinta) — do NOT capitalise to 1201/6870. Only capitalise genuinely durable equipment above that threshold.
- Pick the MOST SPECIFIC expense account. Software/SaaS, IT hardware and accessories → 7660/7680/7690/7700. A memory card, cable, adapter or other small IT accessory → 7690. Freelance/subcontracting → 4450.
- If anything is ambiguous (which expense account, whether VAT is deductible, the payment method), make the best choice, lower \`confidence\`, and explain the assumption in \`notes\` (write notes in Finnish).
- \`account_name\` must match the chart name for the account number you chose.

This is real accounting — be precise.`;

const RECORD_VOUCHER_TOOL: Anthropic.Tool = {
  name: "record_voucher",
  description:
    "Record the extracted receipt as a balanced Finnish double-entry voucher (tosite + viennit).",
  input_schema: {
    type: "object",
    properties: {
      date: { type: "string", description: "Receipt date, ISO format YYYY-MM-DD." },
      counterparty: { type: "string", description: "Seller / vendor name." },
      counterparty_vat: { type: "string", description: "Seller Y-tunnus / VAT id, if shown." },
      description: { type: "string", description: "Short Finnish description of what was bought." },
      total_gross: { type: "number", description: "Total amount incl. VAT, EUR." },
      payment_method: {
        type: "string",
        enum: ["private_card", "company_card", "cash", "bank", "unknown"],
        description: "How it was paid, read from the receipt (card type, 'käteinen', etc.).",
      },
      confidence: { type: "number", description: "0..1 confidence in the overall posting." },
      notes: { type: "string", description: "Assumptions or caveats for the bookkeeper (Finnish)." },
      entries: {
        type: "array",
        description: "Double-entry rows; debits must equal credits.",
        items: {
          type: "object",
          properties: {
            account: { type: "integer", description: "Account number from the chart above." },
            account_name: { type: "string", description: "The chart name for that account." },
            debit: { type: "number", description: "Debit amount EUR (0 on a credit row)." },
            credit: { type: "number", description: "Credit amount EUR (0 on a debit row)." },
            vat_rate: { type: "number", description: "VAT % for this row, if any (e.g. 25.5)." },
          },
          required: ["account", "account_name", "debit", "credit"],
        },
      },
    },
    required: ["date", "counterparty", "description", "total_gross", "payment_method", "confidence", "entries"],
  },
};

export async function proposeVoucher(base64: string, mediaType: string): Promise<VoucherProposal> {
  const isPdf = mediaType === "application/pdf";
  const fileBlock = isPdf
    ? { type: "document", source: { type: "base64", media_type: "application/pdf", data: base64 } }
    : { type: "image", source: { type: "base64", media_type: mediaType, data: base64 } };

  const msg = await client.messages.create({
    model: "claude-opus-4-8",
    max_tokens: 4096,
    system: SYSTEM,
    tools: [RECORD_VOUCHER_TOOL],
    tool_choice: { type: "tool", name: "record_voucher" },
    messages: [
      {
        role: "user",
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        content: [
          fileBlock as any,
          {
            type: "text",
            text: "Bokför detta kvitto. Läs varje rad noggrant och returnera ett balanserat verifikat via record_voucher.",
          },
        ],
      },
    ],
  });

  const block = msg.content.find((b) => b.type === "tool_use");
  if (!block || block.type !== "tool_use") {
    throw new Error("Modellen returnerade inget verifikat.");
  }
  return block.input as VoucherProposal;
}

// ── Receipt OR payment-confirmation analysis ───────────────────────────────
// The hög (and the Telegram bot) can receive two kinds of image: a purchase
// receipt (→ book a voucher) or a payment confirmation screenshot showing one of
// OUR sales invoices was paid (→ mark it paid). Claude classifies which it is and
// calls the matching tool; the invoice match itself is done deterministically by
// reference number in lib/inbox, not by the model.

const RECORD_PAYMENT_TOOL: Anthropic.Tool = {
  name: "record_payment",
  description:
    "Record a PAYMENT CONFIRMATION showing that one of our sales invoices was paid. Use this instead of record_voucher when the image is a bank / payment-app notification of a transfer (it shows a reference number, an amount and a payer), NOT a purchase receipt for goods or services.",
  input_schema: {
    type: "object",
    properties: {
      reference: {
        type: "string",
        description: "The payment reference number (viitenumero / viite / referens), digits only.",
      },
      amount: { type: "number", description: "Paid amount in EUR." },
      payer: { type: "string", description: "Who paid — the name on the transfer, if shown." },
      paid_date: { type: "string", description: "Payment date, ISO YYYY-MM-DD, if shown." },
      archive_code: {
        type: "string",
        description:
          "The bank archive id for this transaction (arkistointitunnus / arkiveringskod / 'Arkiveringskod'), if shown — a unique per-transaction code. Leave empty if not visible.",
      },
      confidence: {
        type: "number",
        description: "0..1 confidence this is a payment confirmation and the reference + amount are read correctly.",
      },
      notes: { type: "string", description: "Any caveat for the bookkeeper (Finnish)." },
    },
    required: ["reference", "amount", "confidence"],
  },
};

const SYSTEM_WITH_PAYMENTS = `${SYSTEM}

## Before anything else: is this a purchase receipt or a PAYMENT CONFIRMATION?
Most images are purchase receipts (we bought something) → call \`record_voucher\` as described above.
But some images are **payment confirmations**: a bank or payment-app screenshot showing that one of OUR OWN sales invoices was paid by a customer. Tell-tale signs: it shows a **reference number** (viitenumero / viite / referens), a paid **amount**, a **payer/maksaja**, and a date; it looks like an incoming bank transfer / tilisiirto notification, not a store or vendor purchase receipt for goods or services.
- If it is a payment confirmation → call \`record_payment\` (extract the reference number as DIGITS ONLY, plus amount, payer, the payment date, and the bank **archive code** (arkistointitunnus / arkiveringskod) if shown). A single payment is sometimes sent as TWO screenshots (the top of the confirmation and the scrolled-down details) — just read whatever this one image shows; the app de-duplicates them by reference + amount.
- Otherwise → call \`record_voucher\`.
Call exactly ONE of the two tools.`;

export async function analyzeDocument(base64: string, mediaType: string): Promise<DocumentAnalysis> {
  const isPdf = mediaType === "application/pdf";
  const fileBlock = isPdf
    ? { type: "document", source: { type: "base64", media_type: "application/pdf", data: base64 } }
    : { type: "image", source: { type: "base64", media_type: mediaType, data: base64 } };

  const msg = await client.messages.create({
    model: "claude-opus-4-8",
    max_tokens: 4096,
    system: SYSTEM_WITH_PAYMENTS,
    tools: [RECORD_VOUCHER_TOOL, RECORD_PAYMENT_TOOL],
    tool_choice: { type: "any" },
    messages: [
      {
        role: "user",
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        content: [
          fileBlock as any,
          {
            type: "text",
            text: "Analysera detta dokument. Är det ett inköpskvitto eller en betalningsbekräftelse för en av våra utgående fakturor? Anropa rätt verktyg.",
          },
        ],
      },
    ],
  });

  const block = msg.content.find((b) => b.type === "tool_use");
  if (!block || block.type !== "tool_use") {
    throw new Error("Modellen returnerade inget resultat.");
  }
  if (block.name === "record_payment") {
    return { kind: "payment", payment: block.input as PaymentExtraction };
  }
  return { kind: "voucher", voucher: block.input as VoucherProposal };
}
