// Duudin's lean chart of accounts — a curated subset of the Liikekirjuri /
// Kirjanpitoasetus standard chart, tailored to a Finnish web-agency Oy.
//
// WHY a subset: the full Kitsas chart has 871 accounts spanning every industry.
// A web agency touches ~50. Same authentic numbering (so the accountant and the
// official tuloslaskelma/tase map cleanly) — just the rows we actually use.
// Add an account on demand when a purchase doesn't fit any of these.
//
// VAT: 25.5 % is the current Finnish standard rate (raised from 24 % on 1.9.2024).

import type { Account } from "./types";

export const STANDARD_VAT = 25.5;

export const CHART: Account[] = [
  // ── VASTAAVAA / Aktiva ────────────────────────────────────────────────
  { number: 1201, name: "Kalusto ja muu irtain", nameSv: "Inventarier och annat lösöre", kind: "asset", group: "Pysyvät vastaavat / Anläggningstillgångar", vatDefault: null },
  { number: 1701, name: "Myyntisaamiset", nameSv: "Kundfordringar", kind: "asset", group: "Vaihtuvat vastaavat / Omsättningstillgångar", vatDefault: null },
  { number: 1763, name: "Arvonlisäverosaamiset", nameSv: "Momsfordran (avdragsgill ingående moms)", kind: "asset", group: "Vaihtuvat vastaavat / Omsättningstillgångar", vatDefault: null },
  { number: 1849, name: "Muut siirtosaamiset", nameSv: "Övriga interimsfordringar", kind: "asset", group: "Vaihtuvat vastaavat / Omsättningstillgångar", vatDefault: null },
  { number: 1900, name: "Käteisvarat", nameSv: "Kassa", kind: "asset", group: "Rahat ja pankkisaamiset / Likvida medel", vatDefault: null },
  { number: 1910, name: "Pankkitili 1", nameSv: "Bankkonto 1", kind: "asset", group: "Rahat ja pankkisaamiset / Likvida medel", vatDefault: null },

  // ── VASTATTAVAA / Passiva — Oma pääoma / Eget kapital ─────────────────
  { number: 2001, name: "Osakepääoma", nameSv: "Aktiekapital", kind: "equity", group: "Oma pääoma / Eget kapital", vatDefault: null },
  { number: 2061, name: "Sijoitetun vapaan pääoman rahasto", nameSv: "Fond för inbetalt fritt eget kapital (SVOP)", kind: "equity", group: "Oma pääoma / Eget kapital", vatDefault: null },
  { number: 2251, name: "Edellisten tilikausien voitto/tappio", nameSv: "Balanserad vinst/förlust", kind: "equity", group: "Oma pääoma / Eget kapital", vatDefault: null },

  // ── Vieras pääoma / Främmande kapital (skulder) ──────────────────────
  { number: 2871, name: "Ostovelat", nameSv: "Leverantörsskulder", kind: "liability", group: "Lyhytaikainen vieras pääoma / Kortfristiga skulder", vatDefault: null },
  { number: 2921, name: "Ennakonpidätysvelka", nameSv: "Förskottsinnehållningsskuld", kind: "liability", group: "Lyhytaikainen vieras pääoma / Kortfristiga skulder", vatDefault: null },
  { number: 2922, name: "Maksettava arvonlisävero", nameSv: "Moms att betala", kind: "liability", group: "Lyhytaikainen vieras pääoma / Kortfristiga skulder", vatDefault: null },
  { number: 2931, name: "TyEL-velka", nameSv: "ArPL-skuld (pension)", kind: "liability", group: "Lyhytaikainen vieras pääoma / Kortfristiga skulder", vatDefault: null },
  { number: 2939, name: "Arvonlisäverovelka", nameSv: "Momsskuld (utgående moms)", kind: "liability", group: "Lyhytaikainen vieras pääoma / Kortfristiga skulder", vatDefault: null },
  { number: 2941, name: "Velat osakkaille", nameSv: "Skulder till delägare", kind: "liability", group: "Lyhytaikainen vieras pääoma / Kortfristiga skulder", vatDefault: null },
  { number: 2949, name: "Muut lyhytaikaiset velat", nameSv: "Övriga kortfristiga skulder", kind: "liability", group: "Lyhytaikainen vieras pääoma / Kortfristiga skulder", vatDefault: null },

  // ── TULOSLASKELMA / Resultaträkning — Liikevaihto / Omsättning ───────
  { number: 3000, name: "Myynti", nameSv: "Försäljning (inhemsk, 25,5 %)", kind: "income", group: "Liikevaihto / Omsättning", vatDefault: STANDARD_VAT },
  { number: 3010, name: "Myynti 2", nameSv: "Försäljning (momsfri / EU-tjänst)", kind: "income", group: "Liikevaihto / Omsättning", vatDefault: 0 },

  // ── Materiaalit ja palvelut / Material och tjänster ──────────────────
  { number: 4000, name: "Ostot", nameSv: "Inköp", kind: "expense", group: "Materiaalit ja palvelut / Material och tjänster", vatDefault: STANDARD_VAT },
  { number: 4450, name: "Alihankinta", nameSv: "Underleverantörer / frilans", kind: "expense", group: "Materiaalit ja palvelut / Material och tjänster", vatDefault: STANDARD_VAT },

  // ── Henkilöstökulut / Personalkostnader ──────────────────────────────
  { number: 5010, name: "Kuukausipalkat", nameSv: "Månadslöner", kind: "expense", group: "Henkilöstökulut / Personalkostnader", vatDefault: null },
  { number: 6100, name: "YEL-maksut", nameSv: "FöPL-avgifter (företagarpension)", kind: "expense", group: "Henkilöstökulut / Personalkostnader", vatDefault: null },
  { number: 6300, name: "Sairausvakuutusmaksut", nameSv: "Sjukförsäkringsavgifter", kind: "expense", group: "Henkilöstökulut / Personalkostnader", vatDefault: null },

  // ── Poistot / Avskrivningar ──────────────────────────────────────────
  { number: 6870, name: "Poisto koneista ja kalustosta", nameSv: "Avskrivning maskiner och inventarier", kind: "expense", group: "Poistot / Avskrivningar", vatDefault: null },

  // ── Liiketoiminnan muut kulut — IT (kärnan för ett webbyrå) ──────────
  { number: 7660, name: "Atk-ohjelmistot, päivitykset ja ylläpito", nameSv: "Mjukvara/SaaS, uppdateringar och underhåll", kind: "expense", group: "IT-kulut / IT-kostnader", vatDefault: STANDARD_VAT },
  { number: 7680, name: "Atk-laitehankinnat (< 3v. kalusto)", nameSv: "IT-utrustning (kortlivad)", kind: "expense", group: "IT-kulut / IT-kostnader", vatDefault: STANDARD_VAT },
  { number: 7690, name: "Atk-laitteiden pienhankinnat", nameSv: "IT-utrustning, småanskaffningar", kind: "expense", group: "IT-kulut / IT-kostnader", vatDefault: STANDARD_VAT },
  { number: 7700, name: "Muut atk-laite- ja -ohjelmistokulut", nameSv: "Övriga IT-kostnader", kind: "expense", group: "IT-kulut / IT-kostnader", vatDefault: STANDARD_VAT },
  { number: 7750, name: "Koneiden ja kaluston pienhankinnat", nameSv: "Maskiner/inventarier, småanskaffningar", kind: "expense", group: "IT-kulut / IT-kostnader", vatDefault: STANDARD_VAT },

  // ── Toimitila / Lokal ────────────────────────────────────────────────
  { number: 7230, name: "Toimitilavuokrat", nameSv: "Lokalhyra", kind: "expense", group: "Liiketoiminnan muut kulut / Övriga rörelsekostnader", vatDefault: null },

  // ── Matkat / Resor ───────────────────────────────────────────────────
  { number: 7800, name: "Matkaliput", nameSv: "Resebiljetter", kind: "expense", group: "Matkakulut / Resekostnader", vatDefault: STANDARD_VAT },
  { number: 7870, name: "Kilometrikorvaukset", nameSv: "Kilometerersättningar", kind: "expense", group: "Matkakulut / Resekostnader", vatDefault: 0 },
  { number: 7880, name: "Päivärahat", nameSv: "Dagtraktamenten", kind: "expense", group: "Matkakulut / Resekostnader", vatDefault: 0 },

  // ── Markkinointi / Marknadsföring ────────────────────────────────────
  { number: 8050, name: "Mainostoimistopalvelut", nameSv: "Reklambyråtjänster", kind: "expense", group: "Markkinointi / Marknadsföring", vatDefault: STANDARD_VAT },
  { number: 8090, name: "Internetmainonta", nameSv: "Internetannonsering", kind: "expense", group: "Markkinointi / Marknadsföring", vatDefault: STANDARD_VAT },
  { number: 8120, name: "Mainosmateriaali ja tarvikkeet", nameSv: "Reklammaterial och tillbehör", kind: "expense", group: "Markkinointi / Marknadsföring", vatDefault: STANDARD_VAT },

  // ── Hallinto / Administration ────────────────────────────────────────
  { number: 8340, name: "Koulutus", nameSv: "Utbildning", kind: "expense", group: "Hallintokulut / Administrativa kostnader", vatDefault: STANDARD_VAT },
  { number: 8370, name: "Vuokratyövoima", nameSv: "Inhyrd arbetskraft", kind: "expense", group: "Hallintokulut / Administrativa kostnader", vatDefault: STANDARD_VAT },
  { number: 8380, name: "Taloushallintopalvelut", nameSv: "Bokföringstjänster", kind: "expense", group: "Hallintokulut / Administrativa kostnader", vatDefault: STANDARD_VAT },
  { number: 8390, name: "Tilintarkastuspalvelut", nameSv: "Revisionstjänster", kind: "expense", group: "Hallintokulut / Administrativa kostnader", vatDefault: STANDARD_VAT },
  { number: 8410, name: "Laki ja konsultointipalvelut", nameSv: "Juridik- och konsulttjänster", kind: "expense", group: "Hallintokulut / Administrativa kostnader", vatDefault: STANDARD_VAT },
  { number: 8480, name: "Jäsenmaksut", nameSv: "Medlemsavgifter", kind: "expense", group: "Hallintokulut / Administrativa kostnader", vatDefault: 0 },
  { number: 8510, name: "Matkapuhelinkulut", nameSv: "Mobiltelefonkostnader", kind: "expense", group: "Hallintokulut / Administrativa kostnader", vatDefault: STANDARD_VAT },
  { number: 8530, name: "Datasiirtokulut", nameSv: "Datatrafik / internet", kind: "expense", group: "Hallintokulut / Administrativa kostnader", vatDefault: STANDARD_VAT },
  { number: 8540, name: "Posti- ja lähettikulut", nameSv: "Post- och budkostnader", kind: "expense", group: "Hallintokulut / Administrativa kostnader", vatDefault: STANDARD_VAT },
  { number: 8560, name: "Rahaliikenteen kulut", nameSv: "Bankavgifter (penningtrafik)", kind: "expense", group: "Hallintokulut / Administrativa kostnader", vatDefault: 0 },
  { number: 8580, name: "Vastuuvakuutukset", nameSv: "Ansvarsförsäkringar", kind: "expense", group: "Hallintokulut / Administrativa kostnader", vatDefault: 0 },
  { number: 8600, name: "Muut vakuutukset", nameSv: "Övriga försäkringar", kind: "expense", group: "Hallintokulut / Administrativa kostnader", vatDefault: 0 },
  { number: 8620, name: "Toimistotarvikkeet", nameSv: "Kontorsmaterial", kind: "expense", group: "Hallintokulut / Administrativa kostnader", vatDefault: STANDARD_VAT },
  { number: 8650, name: "Kokous- ja neuvottelukulut", nameSv: "Möteskostnader", kind: "expense", group: "Hallintokulut / Administrativa kostnader", vatDefault: STANDARD_VAT },
  { number: 8680, name: "Muut hallintokulut", nameSv: "Övriga administrativa kostnader", kind: "expense", group: "Hallintokulut / Administrativa kostnader", vatDefault: STANDARD_VAT },

  // ── Rahoitus / Finansiella poster ────────────────────────────────────
  { number: 9250, name: "Muut korkotuotot", nameSv: "Övriga ränteintäkter", kind: "income", group: "Rahoitustuotot ja -kulut / Finansiella poster", vatDefault: null },
  { number: 9550, name: "Muut korkokulut", nameSv: "Övriga räntekostnader", kind: "expense", group: "Rahoitustuotot ja -kulut / Finansiella poster", vatDefault: null },

  // ── Verot / Skatter ──────────────────────────────────────────────────
  { number: 9900, name: "Ennakkoverot", nameSv: "Förskottsskatter", kind: "expense", group: "Verot / Skatter", vatDefault: null },
  { number: 9940, name: "Tilikauden verojaksotus", nameSv: "Periodisering av skatt", kind: "expense", group: "Verot / Skatter", vatDefault: null },
];

/** Compact chart rendering for the model prompt. */
export function chartForPrompt(): string {
  return CHART.map(
    (a) => `${a.number}\t${a.name} (${a.nameSv}) — ${a.kind}${a.vatDefault != null ? `, alv ${a.vatDefault}%` : ""}`,
  ).join("\n");
}
