# Base (Uber) design tokens — Duudin reference

Extracted from base.uber.com + the open-source `uber/baseweb` token source. This is the
single source for our Tailwind theme. We follow Base closely but round surfaces to 8px
(Base uses 0px) for a smoother, Stripe-like feel — a deliberate, agreed divergence.

## Color (light)
| Role | Hex |
|---|---|
| white / surface | `#FFFFFF` |
| black / primary / content | `#000000` |
| gray-50 (canvas, hover, borders) | `#F3F3F3` |
| gray-100 | `#E8E8E8` |
| gray-200 | `#DDDDDD` |
| gray-400 (disabled text) | `#A6A6A6` |
| gray-500 (icon idle) | `#868686` |
| gray-700 (content-tertiary) | `#5E5E5E` |
| gray-800 (content-secondary) | `#4B4B4B` |
| gray-900 | `#282828` |
| accent (blue-600) | `#276EF1` |
| accent-light (blue-50) | `#EFF4FE` |
| positive (green-600) | `#0E8345` |
| positive-light (green-50) | `#EAF6ED` |
| negative (red-600) | `#DE1135` |
| negative-light (red-50) | `#FFF0EE` |
| warning (yellow-300) | `#F6BC2F` |
| warning-content (yellow-600) | `#9F6402` |

## Typography (font100→ scale)
Primary family: `UberMoveText, system-ui, "Helvetica Neue", Helvetica, Arial, sans-serif`.
Display family: `UberMove, …` (headings, weight 700).
Key UI styles: ParagraphSmall 14/400/lh20 · LabelSmall 14/500/lh16 · ParagraphMedium 16/400/lh24 ·
LabelMedium 16/500/lh20 · HeadingXSmall 20/700/lh28 · HeadingSmall 24/700/lh32 · HeadingMedium 28/700/lh36.

## Spacing — 4px grid
scale100=4 · 200=6 · 300=8 · 400=10 · 500=12 · 600=16 · 700=20 · 800=24 · 900=32 · 1000=40 · 1200=48 · 1400=56.

## Radius / Elevation
Button/Input/Popover radius = 8px. Base surfaces (Card/Modal) = 0px (we override to 8px). Tag = pill 24px.
Shadows: shadow400 `0 1px 4px hsla(0,0%,0%,.16)` · shadow500 `0 2px 8px /.16` · menu `0 4px 16px rgba(0,0,0,.12)`.
Borders: border200 `1px solid rgba(0,0,0,.08)`; borderOpaque `#F3F3F3`. Focus ring: `3px solid #276EF1`.

## Icons
Remix Icon (`@remixicon/react`), line variants, 20px default in nav/buttons (16px compact, 24px large).

## Components (key dims)
- **Button** primary: bg `#000`, text `#FFF`, h48 (compact h36), radius 8, LabelMedium. Secondary: bg `#F3F3F3`/text black. Tertiary: transparent/hover `#F3F3F3`.
- **Input**: 2px border (idle borderOpaque `#F3F3F3` → looks borderless), focus border black + bg white, radius 8, h44 default. Placeholder `#5E5E5E`.
- **Card/Surface**: bg white, 1px `#F3F3F3` border, (Base 0px → we use 8px radius), pad 16–24.
- **Sidebar**: width ~240px, bg white, right border `#F3F3F3`. Item h48, pad 12v/24l, font 16/400. Active: bg `#F3F3F3` + 2px black left-border + black text. Hover: bg `#F3F3F3`.
- **Topbar**: h56, bg white, bottom border `1px #F3F3F3`, pad 16h.
- **Table**: header LabelSmall 14/500, cell ParagraphSmall 14/400, row 44 (compact 32), divider border200, striped alt `#F3F3F3`.
- **Tabs**: inactive text `#5E5E5E`, active text black + 3px black bottom-border.
- **Badge**: circle 16/20px, bg negative `#DE1135` or accent `#276EF1`, text white.
