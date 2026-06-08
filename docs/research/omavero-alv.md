# OmaVero arvonlisäveroilmoitus — exact box reference (PHASE 2)

Researched 2026-06-08 (firecrawl). Authoritative: Verohallinto record description **VSRALVKV v1.10 (27.2.2026)** — canonical element codes.
- Filling instructions: https://www.vero.fi/alv/tayttoohje
- VAT rates + history: https://www.vero.fi/yritykset-ja-yhteisot/verot-ja-maksut/arvonlisaverotus/arvonlisaveroprosentit/
- Record description (box codes): https://www.vero.fi/contentassets/ef5905e0f5b74bcba89aa9ba9c34015d/verohallinto_tietuekuvaus_vsralvkv_290824.pdf

## Rates (period-dependent — IMPORTANT)
- **25,5 %** standard — since **1.9.2024** (was 24 %). Box 301.
- **13,5 %** reduced — since **1.1.2026** (was **14 %** for 1.1.2025–31.12.2025). Box 302. **Render the label period-dependent.**
- **10 %** reduced — unchanged (newspapers/periodicals from 1.1.2026). Box 303.

## Declaration boxes (render in this order for zero-friction transcription)

### A. Tax on sales/purchases
| Box | Finnish label | SV gloss | Feeds from (our ledger) |
|-----|---------------|----------|-------------------------|
| 301 | Vero kotimaan myynnistä: 25,5 % | Skatt inhemsk förs. 25,5 % | sales 3000 × 25,5 % → output VAT 2939 |
| 302 | Vero kotimaan myynnistä: 13,5 % | …13,5 % | sales @13,5 % → 2939 |
| 303 | Vero kotimaan myynnistä: 10 % | …10 % | sales @10 % → 2939 |
| 305 | Vero tavaraostoista muista EU-maista | Skatt varuinköp EU | reverse-charge intra-EU goods |
| 306 | Vero palveluostoista muista EU-maista | Skatt tjänsteinköp EU | reverse-charge EU services |
| 304 | Vero tavaroiden maahantuonnista EU:n ulkopuolelta | Skatt varuimport utanför EU | self-assessed import VAT |
| 318 | Vero rakentamispalvelun ja metalliromun ostoista | Bygg/metallskrot inköp | reverse-charge construction/scrap @25,5 % |
| 307 | Verokauden vähennettävä vero | Avdragsgill skatt | input VAT 1763 (+ deductible parts of 304/305/306/318) |

### B. Result
| Box | Finnish | SV | Formula |
|-----|---------|----|---------|
| 308 | Maksettava vero / Palautukseen oikeuttava vero (-) | Skatt att betala / återbäring (-) | (301+302+303+304+305+306+318) − 307 |

### C. Turnover/purchase bases (no VAT, mandatory)
| Box | Finnish | SV | Feeds from |
|-----|---------|----|-----------|
| 309 | 0-verokannan alainen liikevaihto | Omsättning nollskattesats | 3010 zero-rate sales (exports, etc.) |
| 311 | Tavaroiden myynnit muihin EU-maihin | Varuförs. EU | intra-EU goods supplies (also EC Sales List) |
| 312 | Palveluiden myynnit muihin EU-maihin | Tjänsteförs. EU | general-rule services to EU businesses |
| 313 | Tavaraostot muista EU-maista | Varuinköp EU | base for 305 (must be ≠0 when 305≠0) |
| 314 | Palveluostot muista EU-maista | Tjänsteinköp EU | base for 306 |
| 310 | Tavaroiden maahantuonnit EU:n ulkopuolelta | Varuimport utanför EU | base for 304 |
| 319 | Rakentamispalvelun ja metalliromun myynnit | Bygg/metallskrot förs. | reverse-charge sales |
| 320 | Rakentamispalvelun ja metalliromun ostot | Bygg/metallskrot inköp | base for 318 |

## Notes
- "Palveluostot EU:n ulkopuolelta" has **no base box** → VAT goes in 301 (+307 if deductible).
- Nil return: element 056=1 ("Ei toimintaa") — but not if you have 0-rate sales (309).
- **Obsolete, do NOT render (periods from 1.1.2025):** 315, 316, 317, 336, 337 (alarajahuojennus + maksuperusteinen).
- For our lean web-agency Oy today: only 301 (and 307) are normally non-zero; 309 when invoicing EU/abroad. Build all boxes but auto-collapse zero rows except 301/307/308.
