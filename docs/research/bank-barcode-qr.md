# Finnish Bank Payment Barcode & QR — Implementation Spec

Researched 2026-06-08 (firecrawl). Authoritative sources:
- Bank Bar Code Guide v5.3, Finanssiala ry: https://www.finanssiala.fi/wp-content/uploads/2021/03/Bank_bar_code_guide.pdf
- QR code in Credit Transfer Forms (Jul 2015), Finanssiala ry: https://www.finanssiala.fi/wp-content/uploads/2021/03/QR_code_in_credit_transfer_forms.pdf
- Reference impl (MIT): https://github.com/akselinurmio/virtuaaliviivakoodi

> The 54-digit string is the contract. A valid virtuaaliviivakoodi is **always exactly 54 digits**; assert it.

**Cross-checked against Kitsas (2026-06-08):** our `lib/bankbar.ts` is a verbatim logical match to Kitsas's production C++ source `kitsas/model/lasku.cpp` (repo `github.com/artoh/kitupiikki`, GPLv3) — both the virtuaaliviivakoodi (lines 76–90) and the `QRkooditieto` QR builder (lines 93–110: `BCD`/`001`/`1`/`SCT`, reference on creditor-reference line 10, due date `ReqdExctnDt/YYYY-MM-DD`). One Kitsas behavior adopted: **no BIC → emit no QR** (`if(bic.isEmpty()) return QByteArray()`), since EPC `001` requires the BIC. Verified by `scripts/verify-bankbar.ts`.

## 1. Virtuaaliviivakoodi (pankkiviivakoodi)

Fixed **54-digit** numeric string, rendered as **Code 128, Character Set C**. Only **FI IBANs**.

### Version 4 (domestic reference / viitenumero)
| # | Field | Len | Rule |
|---|-------|-----|------|
| 1 | Version | 1 | `4` |
| 2 | Account | 16 | IBAN: strip `FI`, **KEEP** the 2 national check digits → 16 digits |
| 3 | Euros | 6 | integer euros, left zero-pad |
| 4 | Cents | 2 | `00`–`99` |
| 5 | Reserve | 3 | `000` |
| 6 | Reference | 20 | domestic viitenumero, digits only, **left zero-pad to 20** |
| 7 | Due date | 6 | `YYMMDD`, or `000000` if none |

### Version 5 (RF creditor reference, ISO 11649)
| # | Field | Len | Rule |
|---|-------|-----|------|
| 1 | Version | 1 | `5` |
| 2 | Account | 16 | same as v4 |
| 3 | Euros | 6 | |
| 4 | Cents | 2 | |
| 5 | RF ref | 23 | `checkDigits(2)` + `body.padStart(21,'0')` — i.e. 2 RF check digits first, then zero-pad the middle, then body. **No reserve field in v5.** |
| 6 | Due date | 6 | `YYMMDD`/`000000` |

RF refs containing letters after `RF` cannot be encoded (numeric barcode only).
Amount unknown / > 99,999,999 cents → euros+cents = `00000000`.

### Algorithm (pseudocode)
```
function virtuaaliviivakoodi({ iban, reference, cents = 0, due = null }):
    assert iban.startsWith("FI")
    account = stripSpaces(iban).slice(2)          # 16 digits
    assert account.length == 16 && isNumeric(account)
    euros  = String(floor(cents/100)).padStart(6,'0')
    centsF = String(cents%100).padStart(2,'0')
    dueF   = due ? toYYMMDD(due) : "000000"
    if reference.startsWith("RF"):
        refField = reference.slice(2,4) + reference.slice(4).padStart(21,'0')   # 23
        code = "5" + account + euros + centsF + refField + dueF
    else:
        refField = String(reference).replace(/\D/g,'').padStart(20,'0')         # 20
        code = "4" + account + euros + centsF + "000" + refField + dueF
    assert code.length == 54 && isNumeric(code)
    return code
```

### ✅ Verified example
IBAN **FI00 0000 0000 0000 00**, **765.39 EUR**, viite **1003190**, due **2026-03-30**:
`4`+`4939390066136755`+`000765`+`39`+`000`+`00000000000001003190`+`260330`
= **`449393900661367550007653900000000000000001003190260330`** (54 digits)

Spec test invoices reproduced exactly:
- v4: `FI00 0000 0000 0000 00`, 482.99, ref 559582243294671, due 31.01.2012 → `458101710000001220004829900000000559582243294671120131`
- v5: same acct, RF06 559582243294671, due 31.1.2010 → `558101710000001220004829906000000559582243294671100131`

### Print (Code 128C)
- Symbology Code 128 subset C only; library adds Mod-103 check + Start/Stop — **do not** add them to the data.
- Width ≤105 mm (≥70 mm ideal). Height 10–12.7 mm. Quiet zones ≥20 mm L/R. No human-readable text directly above/below bars (the digit string is printed above the giro form separately as "Virtuaaliviivakoodi <digits>").

## 2. Payment QR ("Maksun tiedot", EPC/SEPA BCD format)
Plain multiline string, fixed order, LF/CRLF separated. Max 331 bytes, ECC level **M**, UTF-8.
```
BCD                         line1  Service Tag (fixed)
001                         line2  Version (fixed)
1                           line3  Charset 1=UTF-8
SCT                         line4  fixed
<BIC>                       line5  beneficiary BIC (8/11)
<Beneficiary name>          line6  max 70
<IBAN>                      line7  no spaces
EUR<amount>                 line8  e.g. EUR765.39 (empty = payer chooses)
<Purpose>                   line9  AT-44, usually empty
<Creditor Reference>        line10 RF or domestic reference (structured)
<Remittance info>           line11 unstructured msg, max 140 (use line10 OR line11)
<Bnf-to-originator>         line12 due date as: ReqdExctnDt/YYYY-MM-DD
```
Build: `["BCD","001","1","SCT",bic,name,iban,`EUR${amount}`,"",reference,"",`ReqdExctnDt/${isoDate}`].join("\n")`

## 3. Libraries (Next 15 / React 19 client component, print-safe SVG)
- Barcode: **`jsbarcode`** → `JsBarcode(svgRef, code, { format:"CODE128C", displayValue:false, margin:0, height:45, width:1 })`
- QR: **`qrcode.react`** → `<QRCodeSVG value={payload} level="M" size={132} marginSize={4} />`
Both render `<svg>` (vector, prints crisp). Mark file `"use client"`.
