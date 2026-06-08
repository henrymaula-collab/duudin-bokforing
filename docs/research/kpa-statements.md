# Finnish Financial Statements (KPA) — schema for a web-agency Oy (PHASE 2)

Researched 2026-06-08 (firecrawl). Sources:
- KPA 1339/1997 (income stmt 1:1 §, balance sheet 1:6 §), amended 1752/2015: https://www.finlex.fi/fi/lainsaadanto/saadoskokoelma/1997/1339
- PMA 1753/2015 (small/micro formats; liite I tuloslaskelma, liite V tase): https://www.finlex.fi/fi/lainsaadanto/saadoskokoelma/2015/1753
- KILA yleisohje: https://kirjanpitolautakunta.fi/documents/8208007/10349155/TP_YLEIS2006.pdf
- Liikekirjuri 2025 tilinpäätösrunko (account-range→line mapping): https://asteri.fi/tiedostot/tilikartat/lk25.pdf

## Sign convention (Liikekirjuri `Kerroin`)
- All P&L accounts × **(−1)** (credit-normal revenue → +, debit-normal expense → −).
- Tase Vastaavaa × **(+1)**, Vastattavaa × **(−1)**. Subtotals are then plain sums.

## Generator rules
- **R** = rollup (sum of ledger accounts in the range). **Σ** = computed subtotal.
- ALL-CAPS lines + roman-numeral group headings + the two grand totals = computed Σ.
- **Omit-empty (PMA 2:8 §):** drop a line that is 0 in both years — but always show LIIKEVAIHTO, the ALL-CAPS subtotals, and TILIKAUDEN VOITTO.
- **Cross-link:** tase `Vastattavaa A.VI Tilikauden voitto (tappio)` = P&L `TILIKAUDEN VOITTO` (carried, not a rollup). This makes the tase balance.
- **Small-company toggle:** collapse income-stmt lines 1–5 into single **Bruttotulos** = R 3000–4499.

## TULOSLASKELMA (kululajikohtainen)
```
LIIKEVAIHTO (Omsättning)                                  Σ→R 3000–3599
  Liiketoiminnan muut tuotot (Övriga rörelseintäkter)     R   3650–3999
  Materiaalit ja palvelut (Material och tjänster)         Σ
    Aineet, tarvikkeet ja tavarat / Ostot                 R   4000–4399
    Varastojen muutos                                     R   4400–4449
    Ulkopuoliset palvelut (Köpta tjänster)                R   4450–4499   ← agency COGS (freelancers)
  Henkilöstökulut (Personalkostnader)                     Σ
    Palkat ja palkkiot                                    R   5000–5999
    Eläkekulut                                            R   6000–6290
    Muut henkilösivukulut                                 R   6300–6699
  Poistot ja arvonalentumiset                             Σ→R 6800–6949
  Liiketoiminnan muut kulut (Övriga rörelsekostnader)     R   7000–8999
LIIKEVOITTO (-TAPPIO)                                      Σ
  Rahoitustuotot ja -kulut                                Σ
    Tuotot pysyvien vastaavien sijoituksista (osingot)    R   9090–9149
    Muut korko- ja rahoitustuotot                         R   9160–9299
    Korkokulut ja muut rahoituskulut                      R   9440–9699
VOITTO (TAPPIO) ENNEN TILINPÄÄTÖSSIIRTOJA JA VEROJA        Σ
  Tilinpäätössiirrot                                      Σ
    Poistoeron muutos                                     R   (poistoero acct)
    Verotusperusteisten varausten muutos                 R   9800–9879
  Tuloverot (Inkomstskatt)                                R   9900–9979
  Muut välittömät verot                                   R   (other-direct-tax)
TILIKAUDEN VOITTO (TAPPIO)                                 Σ
```
(Omitted-when-nil for a lean agency: Valmistevaraston muutos, Valmistus omaan käyttöön, Varastojen muutos, konserni/omistusyhteys lines.)

## TASE
### VASTAAVAA
```
A PYSYVÄT VASTAAVAT                                        Σ
  I Aineettomat hyödykkeet                                Σ
     Kehittämismenot 1000–1029 · Aineettomat oikeudet 1030–1049 ·
     Liikearvo 1050–1069 · Muut 1070–1089 · Ennakkomaksut 1090–1099   (R each)
  II Aineelliset hyödykkeet                               Σ
     Maa-/vesialueet 1100–1109 · Rakennukset 1120–1149 ·
     Koneet ja kalusto 1160–1299 · Muut 1300–1379 · Ennakot 1380–1399  (R each)
  III Sijoitukset                                         Σ
     Muut osakkeet ja osuudet 1440–1469 · Muut saamiset 1470–1499      (R each)
B VAIHTUVAT VASTAAVAT                                      Σ
  I Vaihto-omaisuus 1500–1599                             Σ→R
  II Saamiset                                             Σ
     Myyntisaamiset 1700–1729 (incl 1701) · Lainasaamiset 1750–1759 ·
     Muut saamiset 1760–1779 (ALV-saaminen 1763) · Siirtosaamiset 1800–1859  (R each)
  III Rahoitusarvopaperit 1870–1899                       Σ→R
  IV Rahat ja pankkisaamiset 1900–1999                    R
VASTAAVAA YHTEENSÄ                                         Σ = A + B
```
### VASTATTAVAA
```
A OMA PÄÄOMA                                               Σ
  I Osakepääoma 2000–2004 (2001)                          R
  IV Muut rahastot: SVOP 2060–2069 (2061)                 R
  V Edellisten tilikausien voitto 2251/2090/2371/2375     R
  VI Tilikauden voitto (tappio)                           Σ ← P&L TILIKAUDEN VOITTO (carried)
B TILINPÄÄTÖSSIIRTOJEN KERTYMÄ                             Σ
  Poistoero · Verotusperäiset varaukset 2450–2499         R
C PAKOLLISET VARAUKSET                                     Σ (usually nil)
D VIERAS PÄÄOMA                                            Σ
  Pitkäaikainen: Lainat rahoituslaitoksilta 2620–2649 · Muut 2720–2749   (R)
  Lyhytaikainen: Lainat 2820–2849 · Saadut ennakot 2860–2869 ·
    Ostovelat 2870–2889 · Muut velat 2920–2949 (ALV-velka 2939) ·
    Siirtovelat 2950–2999 (TyEL 2963)                     (R each)
VASTATTAVAA YHTEENSÄ                                       Σ = A+B+C+D  (must equal Vastaavaa yhteensä)
```

## Lean-Oy realistic mapping
revenue 3000–3599; subcontractors 4450–4499; payroll 5000–6699; main cost block 7000–8999
(software 7660, marketing 8050/8090, accounting 8380, telecom 8510/8530); financial 9090–9699; tax 9900–9979.
Tase: equipment 1160–1299, myyntisaamiset 1701, ALV-saaminen 1763, cash 1900–1999;
osakepääoma 2001, SVOP 2061, retained 2251, ALV-velka 2939, ostovelat 2871, TyEL-velka 2963.
Note: our current lean chart uses 7230/7660/7680/7690/7750/7800/8xxx within 7000–8999, all → "Liiketoiminnan muut kulut".
