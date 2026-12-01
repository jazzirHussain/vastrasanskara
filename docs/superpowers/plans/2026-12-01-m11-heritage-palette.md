# M11 — Heritage palette for the web app: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Re-colour the whole staff web app with the Vastrasanskara heritage palette.

**Architecture:** Colours already flow from `apps/web/src/theme.js` (Mantine palettes + `tokens`) and `apps/web/src/styles/app.css` (`--vs-*` variables). Replace the values there, add new palette names with the old names as aliases, then sweep the few hard-coded hexes and the chart tokens.

**Tech Stack:** React, Mantine 7, CSS variables, vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-01-heritage-palette-design.md`

## Global Constraints

- Palette (exact): Silk Ivory `#F6F1E8`, Sandalwood `#D9C7AE`, Clay Beige `#C2A484`, Heritage Brown `#4B3527`, Charcoal `#1D1A18`, Antique Bronze `#87653B`, Moss Sage `#7E8A6D`, Kumkum Red `#8C2E2C`.
- Roles: background ivory; cards/table headers/bands sandalwood or clay (tints for large surfaces); sidebar, primary buttons, headings heritage brown; body text charcoal; borders/icons/links/focus/warnings bronze; success sage; errors/overdue/cancel kumkum red only.
- Text contrast WCAG AA: 4.5:1 for normal text, 3:1 for large text and UI borders. Use darker shades of bronze/sage for small text.
- Keep existing colour prop names and `--vs-*` variable names working (aliases). No PDF, font or layout changes. No dark mode.
- Branch `m11-heritage-palette` off `develop`, merged `--no-ff` at the end. Commit subjects end with `(M11 Task N)`.

## Review Focus

1. Small grey/"dimmed" helper text on ivory and on sandalwood bands stays readable (≥4.5:1) — Task 1 contrast test.
2. White text on filled buttons/badges of every colour used (heritage, bronze, sage, kumkum) ≥4.5:1 — Task 1 contrast test.
3. Status badges keep distinct hues for warning vs success vs error vs neutral — Task 2 test.
4. Sidebar active/hover states stay visible on heritage brown — Task 2 visual check.
5. Charts' two series stay distinguishable for colour-blind users — Task 2 palette validation.

---

### Task 1: Theme tokens, Mantine palettes and CSS variables

**Files:**
- Modify: `apps/web/src/theme.js`, `apps/web/src/styles/app.css`
- Test: `apps/web/src/theme.test.js` (create)

**Interfaces:**
- Produces: Mantine colours `heritage`, `bronze`, `sage`, `kumkum` (10 shades each, token at shade 6) with aliases `indigo→heritage`, `haldi`/`yellow→bronze`, `neem`/`green→sage`, `red→kumkum`; `primaryColor: 'heritage'`; `tokens` gains `ivory, sandal, clay, heritage, charcoal, bronze, sage` (old keys now hold the new colours: `indigo`=heritage, `ink`=charcoal, `chalk`=ivory, `kumkum`=red, `haldi`=bronze, `neem`=sage); CSS vars `--vs-ivory, --vs-sandal, --vs-clay, --vs-heritage, --vs-bronze, --vs-sage` added and the existing `--vs-*` remapped the same way.
- [ ] **Step 1: Write failing tests** in `theme.test.js`: each palette tuple has 10 entries and shade 6 equals its token (`heritage[6] === '#4B3527'`, `bronze[6] === '#87653B'`, `sage[6] === '#7E8A6D'`, `kumkum[6] === '#8C2E2C'`); aliases are the same arrays; `theme.primaryColor === 'heritage'`; a `contrast(a, b)` helper (WCAG relative luminance, in the test) asserts: `tokens.ink` on `tokens.chalk` ≥ 4.5, `tokens.muted` on `tokens.chalk` and on `tokens.sandal` ≥ 4.5, white on each of heritage[6], bronze[7], sage[8], kumkum[6] ≥ 4.5 (or whichever shade Mantine uses for filled variants — assert on that shade), and the shades used for small coloured text (bronze[8], sage[8], kumkum[6]) on ivory ≥ 4.5. Also read `app.css` as text and assert `--vs-chalk: #f6f1e8` (case-insensitive) and `--vs-indigo: #4b3527`.
- [ ] **Step 2: Run** `npx vitest run src/theme.test.js` (from apps/web) — FAIL.
- [ ] **Step 3: Implement** the palettes (generate even lightness steps around each token), tokens, Mantine `black`, `shadows` (warm brown rgba), and the CSS variables; adjust `--vs-muted`/`--vs-rule` warm. If Mantine's filled shade fails white-text contrast for sage/bronze, set the tuple so the filled shade passes.
- [ ] **Step 4: Run** the test — PASS; run the web suite `npx vitest run` — PASS (fix snapshot/colour assertions in existing tests that hard-code old hexes).
- [ ] **Step 5: Commit** `feat(web): heritage palette tokens and theme (M11 Task 1)`

### Task 2: Hard-coded colours, status badges, charts and screen check

**Files:**
- Modify: `apps/web/src/components/StatusBadge.jsx:25-29`, `features/expenses/MonthSummary.jsx:24`, `features/orders/new/DatesStep.jsx:83-87`, `features/production/ProductionPage.jsx:36,48`, `components/charts/chartTokens.css`, plus any other hex found by `grep -rn "#[0-9a-fA-F]\{6\}" src --include=*.jsx --include=*.js --include=*.css` outside `theme.js`/tests; `styles/app.css` surfaces (sidebar, nav active/hover, table header, page bands) use the new variables.
- Test: `apps/web/src/components/components.test.jsx`, `apps/web/src/components/charts/charts.test.jsx`

**Interfaces:**
- Consumes: Task 1 tokens / CSS variables.
- [ ] **Step 1: Write failing tests:** StatusBadge tone colours come from the new palette (warning tone uses bronze, success sage, error kumkum, neutral muted — four distinct text colours); no source file outside `theme.js`, `styles/app.css`, `chartTokens.css` and tests contains an old palette hex (`#2E336B`, `#EEEFF7`, `#B8324A`, `#FBEDEF`, `#C98A12`, `#FCF5E6`, `#875C0C`, `#664609`, `#3C7A56`, `#EBF4EE`, `#F4F5F9`, `#1C1F3A`) — a test that globs `src/**/*.{js,jsx,css}`.
- [ ] **Step 2: Run** `npx vitest run src/components` — FAIL.
- [ ] **Step 3: Implement** replacing hexes with tokens/variables or new-palette tints; set chart series 1 = bronze family, series 2 = sage family (dark-mode variants lighter), grid/axis/track warm; validate the chart pair with the dataviz palette validator (load the `dataviz` skill for its `validate_palette.js`) and update the chartTokens comment with the result.
- [ ] **Step 4: Run** web suite — PASS. Then start the web app (load the `run` skill for how), screenshot Home, Orders, an order page, Bills, a quotation page, Production, Stock, Settings to `<scratchpad>/m11-*.png`, and check sidebar active/hover, badges, alerts and buttons against the spec roles; fix what reads poorly.
- [ ] **Step 5: Commit** `feat(web): heritage colours across badges, charts and screens (M11 Task 2)`

### Finish
- [ ] Full `npm test` green; merge `m11-heritage-palette` into `develop` with `--no-ff`.
