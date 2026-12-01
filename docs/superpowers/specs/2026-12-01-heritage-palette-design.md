# Heritage palette for the web app

Date: 2026-12-01 · Status: approved

## Intent
The owner wants the staff web app to carry the Vastrasanskara brand palette ("earthy, heritage,
timeless"; reference image `WhatsApp Image 2026-12-01 at 10.22.33 PM.jpeg`) instead of today's
indigo/kumkum/haldi/neem workshop palette.

## Palette (exact)
Silk Ivory `#F6F1E8` · Sandalwood `#D9C7AE` · Clay Beige `#C2A484` · Heritage Brown `#4B3527` ·
Charcoal `#1D1A18` · Antique Bronze `#87653B` · Moss Sage `#7E8A6D` · Kumkum Red `#8C2E2C`.
Proportions from the reference: ivory 35%, sandalwood 20%, clay 15%, brown 10%, charcoal 10%,
bronze 5%, sage 3%, red 2%.

## Role mapping (approved)
| Use | Colour |
|---|---|
| Page background | Silk Ivory |
| Cards, table headers, section bands | Sandalwood / Clay Beige (light tints for large surfaces) |
| Sidebar, primary buttons, headings | Heritage Brown |
| Body text | Charcoal |
| Borders, icons, links, focus ring, warnings (due soon, low stock) | Antique Bronze |
| Success / done (ready, paid) | Moss Sage |
| Errors / overdue / cancel only | Kumkum Red |
| Charts | bronze and sage series instead of blue/orange |

## Approaches
- **Swap the tokens centrally (chosen).** Colours already flow from `apps/web/src/theme.js`
  (Mantine palettes, `tokens`) and `apps/web/src/styles/app.css` (`--vs-*`), plus
  `components/charts/chartTokens.css` and ~10 hard-coded hexes. Replace values there; screens
  follow. Cheap and consistent.
- Restyle screen by screen: rejected — hundreds of edits for the same result.
- Rename every colour prop to new palette names: rejected — churn across ~200 call sites; aliases
  give the same result.

## Decisions for the builder
- New Mantine 10-shade palettes `heritage` (brown), `bronze`, `sage`, `kumkum` (new red), each
  centred on its token at shade 6. Keep the old names as aliases so existing props keep working:
  `indigo → heritage`, `haldi`/`yellow → bronze`, `neem`/`green → sage`, `red → kumkum`.
  `primaryColor: 'heritage'`. Keep the `tokens` export's keys (add new ones; old keys point at
  the new colours).
- CSS variables: keep the `--vs-*` names; set `--vs-indigo` → Heritage Brown, `--vs-ink` →
  Charcoal, `--vs-chalk` → Silk Ivory, `--vs-kumkum` → Kumkum Red, `--vs-haldi` → Antique Bronze,
  `--vs-neem` → Moss Sage, `--vs-rule` → a sandalwood-derived hairline, `--vs-muted` → a warm grey
  that passes contrast. Add `--vs-sandal`, `--vs-clay`, `--vs-bronze`, `--vs-sage`, `--vs-heritage`.
- Replace hard-coded hexes with tokens/tints of the new palette.
- Readability: all text/background pairs used for body or small text must meet WCAG AA (4.5:1;
  3:1 for large text and UI borders). Moss Sage `#7E8A6D` and Antique Bronze on ivory are below
  4.5:1 for small text — use darker shades (shade 7–8 of their tuples) for text, keep the token
  for fills/borders/icons. Filled buttons with white text must pass.
- Charts: series colours from bronze and sage (dark-mode variants harmonised), validated with the
  dataviz palette validator as the existing comment describes; grid/axis/track warm.
- Fonts unchanged.

## Non-goals
PDF documents (keep their current gold/navy design), fonts, layout changes, a dark mode.

## Left to the builder
Exact intermediate shades, tint values for surfaces, which surfaces get sandalwood vs clay.
