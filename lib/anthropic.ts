// The bookkeeping engine: a receipt image/PDF -> a balanced Finnish voucher.
// This is where the accounting RULES live. Claude (claude-opus-4-8) reads the
// document with vision, applies these rules against Duudin's chart, and returns
// a structured voucher via a forced tool call (robust structured output).

import Anthropic from "@anthropic-ai/sdk";
import { chartForPrompt, STANDARD_VAT } from "./chart";
import type { VoucherProposal } from "./types";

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
