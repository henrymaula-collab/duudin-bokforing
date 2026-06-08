// Regression check for lib/bankbar.ts against authoritative test vectors.
// Run: node --experimental-strip-types scripts/verify-bankbar.ts
import { virtuaaliviivakoodi, paymentQrPayload, toCents } from "../lib/bankbar.ts";

const cases: { name: string; got: string | null; want: string }[] = [
  {
    name: "v4 — S-Pankki example (765.39, viite 1003190, due 2026-03-30)",
    got: virtuaaliviivakoodi({ iban: "FI00 0000 0000 0000 00", reference: "1003190", cents: toCents(765.39), due: "2026-03-30" }),
    want: "449393900661367550007653900000000000000001003190260330",
  },
  {
    name: "v4 — Finanssiala spec invoice (482.99, ref 559582243294671, due 2012-01-31)",
    got: virtuaaliviivakoodi({ iban: "FI00 0000 0000 0000 00", reference: "559582243294671", cents: toCents(482.99), due: "2012-01-31" }),
    want: "458101710000001220004829900000000559582243294671120131",
  },
  {
    name: "v5 — Finanssiala spec invoice (RF06 559582243294671, due 2010-01-31)",
    got: virtuaaliviivakoodi({ iban: "FI00 0000 0000 0000 00", reference: "RF06559582243294671", cents: toCents(482.99), due: "2010-01-31" }),
    want: "558101710000001220004829906000000559582243294671100131",
  },
];

let ok = true;
for (const c of cases) {
  const pass = c.got === c.want && c.got?.length === 54;
  if (!pass) ok = false;
  console.log(`${pass ? "✅" : "❌"} ${c.name}`);
  if (!pass) {
    console.log(`   got : ${c.got} (len ${c.got?.length})`);
    console.log(`   want: ${c.want} (len ${c.want.length})`);
  }
}

console.log("\nQR payload (example):");
console.log(
  paymentQrPayload({ bic: "SBANFIHH", name: "Duudin AB", iban: "FI00 0000 0000 0000 00", cents: toCents(765.39), reference: "1003190", due: "2026-03-30" }),
);

process.exit(ok ? 0 : 1);
