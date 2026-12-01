# M10 — Quotations, bank/PAN settings and the document design: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show draft bills as numbered, downloadable Quotations that finalize into GST bills; add PAN, bank, terms and signature to branch settings; give every PDF the Vastra Sanskara design.

**Architecture:** A quotation is an `Invoice` in `status: 'draft'` with a new top-level `quotation` field; no code identifiers are renamed, only UI copy. Quotation numbers come from their own counter series (not `DOC_TYPES`, which drives GST registers). All six PDF layouts share one pdfmake frame in `pdfLayouts.js`; the quotation PDF is rendered on request from `draftView`, never stored.

**Tech Stack:** Node/Express, Mongoose, zod (`@vs/shared`), pdfmake 0.2, vitest + supertest, React + Mantine + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-01-quotations-and-document-design-design.md`

## Global Constraints

- Branch `m10-quotations` off `develop`, merged `--no-ff` into `develop` at the end. Commit subjects end with `(M10 Task N)`.
- Do not rename code identifiers (`draft`, `createDraftFromOrder`, `issueInvoice`, `/invoices/...` routes, collections). Only user-visible text changes.
- Display names: "Draft" → "Quotation"; "Drafts" → "Quotations"; "Create bill" → "Create quotation"; "Open draft bill" → "Open quotation"; "Issue bill" → "Finalize & bill"; "Draft bill" (page title) → "Quotation"; "Delete draft" → "Delete quotation".
- Quotation prefix default `V/QO`; validity default `7` days; terms default `"1. Goods once sold will not be taken back or exchanged\n2. All disputes are subject to Karnataka jurisdiction only"`.
- Already-issued PDFs are never re-rendered. Old snapshots lack the new seller fields; every layout must render with them absent.
- Colours: border/ornament gold `#C9A44C`, name/headings navy `#1F2A44`, band beige `#F6EFE2`, logo panel `#EEDFD3`. Serif: Noto Serif Bold (SIL OFL) in `apps/api/assets/fonts/NotoSerif-Bold.ttf`.
- Every task test-first: watch the test fail before writing code. Run the full `npm test` before the final merge.

## Review Focus

1. **Old issued bill rendered with the new layout** (snapshot has no `pan`/`bank`/`terms`/`signatureKey`/`quotation`): must render, omitting those blocks — test in Task 4.
2. **Quotation number taken but draft creation aborts** (e.g. NOTHING_TO_BILL): number must not be used up — test in Task 2.
3. **Two people press "Create quotation" at once**: one draft, one number used — existing 11000 path; test in Task 2.
4. **Quotation PDF for a draft with no lines or a line with no price-list item** (`totals: null`): returns 409 `QUOTATION_INCOMPLETE`, not a 500 — test in Task 5.
5. **A quotation PDF requested for an issued bill**: 404 — test in Task 5.

---

### Task 1: Branch PAN, bank, terms, signature and quotation prefix

**Files:**
- Modify: `packages/shared/src/schemas/branch.js`, `packages/shared/src/schemas/common.js` (add `pan`, `ifsc`)
- Modify: `apps/api/src/modules/branches/model.js`, `apps/api/src/modules/branches/service.js:33-40`
- Modify: `apps/api/src/core/files/purposes.js` (register `branch_signature` like `branch_logo`)
- Modify: `apps/api/src/modules/billing/documents.js` (`sellerSnapshot`)
- Test: `packages/shared/test/branch.test.js` (create if absent), `apps/api/test/branch-documents.test.js` (create)

**Interfaces:**
- Produces: Branch fields `pan: string|null`, `bank: { accountName, accountNumber, ifsc, bankName }` (strings, default `''`), `invoiceTerms: string`, `signatureKey: string|null`, `prefixes.quotation: string` (default `'V/QO'`).
- Produces: `sellerSnapshot(branch)` additionally returns `{ pan, bank, invoiceTerms, signatureKey }`.

- [ ] **Step 1: Write failing tests**
  - Shared: `branchPatchSchema` accepts `{ pan: 'BYBPR1438K', bank: { accountName: 'Vastrasanskara', accountNumber: '015663400001413', ifsc: 'YESB0000156', bankName: 'Yes Bank, Malleswaram' }, invoiceTerms: '1. x', signatureKey: null, prefixes: {...all, quotation: 'V/QO'} }`; rejects `pan: 'BYBPR1438'` (path `pan`), `ifsc: 'YESB1000156'` (5th char must be 0), `accountNumber: '12ab'` (digits, 6–18), `prefixes.quotation: 'V/QO/LONG'` (regex `^[A-Z0-9/-]{1,6}$`), `invoiceTerms` over 1000 chars.
  - API: `PUT /v1/branch` with those fields then `GET /v1/branch` returns them; `signatureKey` not starting with `${branchId}/branch_signature/` → 400 path `signatureKey`; `sellerSnapshot(branch)` includes `pan`, `bank`, `invoiceTerms`, `signatureKey`.
- [ ] **Step 2: Run** `npx vitest run packages/shared/test/branch.test.js apps/api/test/branch-documents.test.js` — expect FAIL (unknown keys / missing fields).
- [ ] **Step 3: Implement** schema fields (`pan`, `ifsc` regexes in `common.js`: `/^[A-Z]{5}\d{4}[A-Z]$/`, `/^[A-Z]{4}0[A-Z0-9]{6}$/`; uppercase-transform both), model fields with defaults (terms default from Global Constraints), signature purpose (PNG/JPEG, same size limit as logo), service check mirroring the logo check, snapshot fields.
- [ ] **Step 4: Run** the two test files — PASS; run `npx vitest run apps/api/test/billing-*.test.js` — PASS.
- [ ] **Step 5: Commit** `feat(branch): PAN, bank details, invoice terms and signature on the branch (M10 Task 1)`

### Task 2: Quotation number, date and validity on drafts

**Files:**
- Modify: `packages/shared/src/schemas/settings.js` (`quotationValidityDays: z.int().min(1).max(90)`, default `7`)
- Modify: `packages/shared/src/schemas/billing.js` (`invoiceDraftSchema` gains optional `validUntil: ymd`)
- Modify: `apps/api/src/modules/billing/model.js` (Invoice discriminator: `quotation: { number, fyCode, date, validUntil }`, default `null`)
- Modify: `apps/api/src/modules/billing/documents.js` (new `takeQuotationNumber`)
- Modify: `apps/api/src/modules/billing/invoices.js` (`createDraftFromOrder`, `createBlankDraft`, `updateDraft`, `issueInvoice` snapshot, `draftView`/`issuedView`)
- Create: `apps/api/src/migrations/002-quotation-numbers.js`; Modify: `apps/api/src/migrations/index.js`
- Test: `apps/api/test/billing-quotations.test.js` (create), `apps/api/test/migrations.test.js`

**Interfaces:**
- Produces: `takeQuotationNumber({ branchId, now }, session) -> { number, fyCode }` — `nextDocumentNumber({ docType: 'quotation', start: settings.numberSeries['quotation:<fy>'] ?? 1 })` formatted with `formatDocumentNumber(branch.prefixes.quotation ?? 'V/QO', fyCode, n)`. Not added to `DOC_TYPES`.
- Produces: invoice JSON `quotation: { number, date, validUntil } | null` on drafts and issued bills; issued `snapshot.quotation = { number, date }`.
- Consumes: Task 1 `prefixes.quotation`.

- [ ] **Step 1: Write failing tests** in `billing-quotations.test.js` (use `billingHelpers`; freeze `clock` at `2026-10-15T06:00:00Z`):
  - `draftFor(order)` returns `quotation: { number: 'V/QO/2627/0001', date: '2026-10-15', validUntil: '2026-10-22' }`; a second order's quotation is `…/0002`.
  - Reopening the same order's draft does not take a new number (still `0001`, counter value 1).
  - A blank draft (`POST /v1/billing/invoices`) also gets a number.
  - `NOTHING_TO_BILL` (order fully billed) leaves the counter unchanged.
  - Two concurrent `from-order` posts → same invoice id, counter value 1.
  - `PUT /invoices/:id` with `validUntil: '2026-10-30'` saves it; `validUntil` before the quotation date → 400 path `validUntil`.
  - After issue, `invoice.quotation.number` is unchanged and `snapshot.quotation` is `{ number, date }`.
  - `settings.quotationValidityDays = 14` → validUntil `2026-10-29`.
  - Migration test: two pre-existing drafts without `quotation` get `0001`, `0002` by `createdAt`; running `up` twice changes nothing; issued bills untouched.
- [ ] **Step 2: Run** `npx vitest run apps/api/test/billing-quotations.test.js apps/api/test/migrations.test.js` — FAIL (`quotation` undefined).
- [ ] **Step 3: Implement.** Take the number inside the existing creation transactions (`createBlankDraft` needs wrapping in `withTransaction`). Migration `002-quotation-numbers` uses `db` directly, per branch and IST financial year of `createdAt`, incrementing the same `counters` doc `doc:<branchId>:quotation:<fy>`, formatting with the branch prefix (`'V/QO'` if unset); filter `{ type: 'invoice', status: 'draft', quotation: null }` makes it idempotent.
- [ ] **Step 4: Run** the tests — PASS; `npx vitest run apps/api/test/billing-*.test.js` — PASS.
- [ ] **Step 5: Commit** `feat(billing): drafts carry a quotation number, date and validity (M10 Task 2)`

### Task 3: Serif font and the shared document frame

**Files:**
- Add: `apps/api/assets/fonts/NotoSerif-Bold.ttf` (+ its OFL licence next to the existing Noto Sans licence)
- Modify: `apps/api/src/core/pdf/render.js` (register `NotoSerif: { normal, bold, italics, bolditalics }` all → the bold file; `pageMargins: [40, 40, 40, 48]`; accept `background` from the definition)
- Create: `apps/api/src/modules/billing/pdfFrame.js`
- Test: `apps/api/test/billing-pdf-frame.test.js` (create)

**Interfaces:**
- Produces (all pure, pdfmake nodes; `snapshot` may lack any new field):
  - `pageBorder(currentPage, pageSize) -> node` — gold double rule inset 20pt with corner ornaments drawn as canvas curves/lines (for `background`).
  - `header(snapshot, { logo, title }) -> node` — logo panel (beige rounded rect, `fit: [110, 110]`, empty panel if no logo), serif navy `legalName` (fontSize 22), `Pan No`/`GSTIN` line (each only if present), phone · email, address line; `title` uppercase top-right.
  - `detailsBand(fields: Array<[label, value]>) -> node` — up to 4 columns, hairline gold rules above/below.
  - `parties(snapshot, { billLabel = 'Bill To', shipLabel = 'Ship To' }) -> node` — two columns split by a gold vertical rule; Bill To shows name, address, GSTIN if any, "Place of Supply <state>".
  - `itemsTable(rows: Array<{ no, name, detail, qty, rate, total }>, { subtotalQty, subtotal }) -> node` — beige header band (`No`, `ITEMS/SERVICES`, `Qty.`, `Rate`, `Total`), detail in grey 8pt under the name, beige SUBTOTAL band.
  - `closing(snapshot, { totalLabel, total, words, signature, extraTotals = [] }) -> node` — left: Terms & Conditions (from `seller.invoiceTerms`, skipped if empty) and Bank Details (skipped if `seller.bank` empty); right: `extraTotals` rows, gold-ruled Total Amount, "Total Amount (in words)", rounded gold signature box with image (if `signature`), "Signature", legal name.
  - `frame(snapshot, content) -> docDefinition` — `{ info, background: pageBorder, content, defaultStyle: { color: '#1F2A44' } }`.
- [ ] **Step 1: Write failing tests:** each builder given a full snapshot (seller with PAN, GSTIN, bank, terms) contains those strings in `JSON.stringify(node)`; given the M4 snapshot fixture used in `billing-pdf.test.js` (no new fields) `closing` has no "Bank Details" and `header` has no "Pan No"; `frame(...)` renders through `renderPdf` to a Buffer starting `%PDF` with and without logo/signature data URLs.
- [ ] **Step 2: Run** `npx vitest run apps/api/test/billing-pdf-frame.test.js` — FAIL (module missing).
- [ ] **Step 3: Implement** `pdfFrame.js` and the render changes.
- [ ] **Step 4: Run** — PASS.
- [ ] **Step 5: Commit** `feat(pdf): the Vastra Sanskara document frame (M10 Task 3)`

### Task 4: The five issued layouts in the new frame

**Files:**
- Modify: `apps/api/src/modules/billing/pdfLayouts.js` (rewrite builders onto `pdfFrame.js`; `documentDefinition(snapshot, { logo, signature })`)
- Modify: `apps/api/src/modules/billing/pdfs.js` (load `signature` from `snapshot.seller.signatureKey` with the existing `logoOf` helper, renamed nothing — call it twice; on render failure retry without both images)
- Test: `apps/api/test/billing-pdf.test.js` (update expectations), new cases there

**Interfaces:**
- Consumes: Task 3 builders.
- Produces: `documentDefinition(snapshot, { logo?, signature? })` — same signature plus `signature`.
- Produces: `taxBlock(snapshot) -> node` (exported from `pdfLayouts.js`) — rows per `snapshot.taxSummary`: HSN, Taxable, then CGST x% / SGST x% (or IGST x%) amounts.

Content per type (all inside the frame):
- **invoice:** title `TAX INVOICE`; band `Invoice No.`, `Invoice Date`, `Due Date`, `Quotation No.` (only if `snapshot.quotation`); "Original for recipient" and "Reverse charge: No" small under the band; items = `snapshot.lines` (name = tidied description first line, detail = remaining lines, qty with unit, rate, total); `taxBlock` then totals with bill discount, advance received and Balance due as `extraTotals`.
- **credit_note:** title `CREDIT NOTE`; band number, date, `Against Bill`, `Bill Date`; reason line; items from its lines; `taxBlock`; total `Credit Total`.
- **receipt_voucher:** title `RECEIPT VOUCHER`; band number, date, order no, receipt no; one row per line (HSN as name); `taxBlock`; total `Advance Received`.
- **receipt / refund:** title `RECEIPT` / `REFUND VOUCHER`; band number, date, mode, reference; parties with `Received From` / `Paid To` and no Ship To; no items table; existing detail rows; total = amount.

- [ ] **Step 1: Write failing tests:** invoice definition contains `TAX INVOICE`, `HSN`, `CGST 2.5%`, the quotation number when present and not when absent, `Bank Details` when seller has bank; each of the five types renders to `%PDF` from the **old** snapshot fixtures already in the file (Review Focus 1); `renderPendingPdfs` passes `signature` (spy on `documentDefinition`).
- [ ] **Step 2: Run** `npx vitest run apps/api/test/billing-pdf.test.js` — FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx vitest run apps/api/test/billing-*.test.js` — PASS. Render one invoice to `$SCRATCHPAD/invoice.pdf` and look at it against `vs_inv.jpeg`.
- [ ] **Step 5: Commit** `feat(billing): bills, credit notes, receipts and vouchers in the new design (M10 Task 4)`

### Task 5: Quotation PDF

**Files:**
- Modify: `apps/api/src/modules/billing/pdfLayouts.js` (`quotation` builder)
- Modify: `apps/api/src/modules/billing/invoices.js` (export `quotationSnapshot(branchId, id)`), `apps/api/src/modules/billing/pdfs.js` (export `renderQuotationPdf(branchId, id, { storage })`), `apps/api/src/modules/billing/service.js` (re-export), `apps/api/src/modules/billing/routes.js`
- Test: `apps/api/test/billing-quotations.test.js`

**Interfaces:**
- Produces: `GET /v1/billing/invoices/:id/quotation.pdf` (`money.view`) → `200 application/pdf`, `Content-Disposition: attachment; filename="<number with / as ->.pdf"`.
- Produces: `quotationSnapshot(branchId, id) -> snapshot` with `docType: 'quotation'`, `title: 'Quotation'`, `number`, `date`, `validUntil`, `seller: sellerSnapshot(branch)`, `customer: customerSnapshot(customer)`, `placeOfSupply`, `lines`, `totals`, `amountInWords`, `notes` — built from `draftView`; throws `notFound()` if not a draft, `businessRule('QUOTATION_INCOMPLETE', 'Finish the quotation first: every line needs a price-list item')` (409) when `totals` is null.
- Quotation layout: title `QUOTATION`; band `Quotation No.`, `Quotation Date`, `Expiry Date`, `HSN CODE` (only if all lines share one HSN); items; **no tax block**; total `Total Amount` = `totals.total`.

- [ ] **Step 1: Write failing tests:** route returns `%PDF` with filename `V-QO-2627-0001.pdf`; definition contains `QUOTATION`, `Expiry Date`, `22/10/2026` and not `CGST`; issued bill → 404; draft with an item-less line → 409 `QUOTATION_INCOMPLETE`; user without `money.view` → 403; nothing written to storage.
- [ ] **Step 2: Run** `npx vitest run apps/api/test/billing-quotations.test.js` — FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — PASS.
- [ ] **Step 5: Commit** `feat(billing): download a quotation as a PDF (M10 Task 5)`

### Task 6: Settings screens for bank, PAN, terms, signature, quotation numbering

**Files:**
- Modify: `apps/web/src/features/settings/BusinessTab.jsx` (sections "PAN & bank details", "Invoice terms", "Signature" upload with preview, purpose `branch_signature`)
- Modify: `apps/web/src/features/settings/NumberingTab.jsx` (quotation prefix field), `apps/web/src/features/settings/MoneyTab.jsx` (quotation validity days)
- Test: `apps/web/src/features/settings/SettingsPage.test.jsx`

- [ ] **Step 1: Write failing tests:** filling PAN `bybpr1438k` saves `BYBPR1438K`; bank fields and terms appear in the PUT `/v1/branch` body; an invalid IFSC shows the API's field error under "IFSC"; quotation prefix saves under `prefixes.quotation`; validity days saves `quotationValidityDays`.
- [ ] **Step 2: Run** `npm test --workspace apps/web -- SettingsPage` — FAIL.
- [ ] **Step 3: Implement** following the existing logo upload and field patterns in the same files.
- [ ] **Step 4: Run** — PASS.
- [ ] **Step 5: Commit** `feat(web): PAN, bank, terms and signature in business settings (M10 Task 6)`

### Task 7: Drafts shown as quotations

**Files:**
- Modify: `apps/web/src/components/StatusBadge.jsx:17`, `apps/web/src/features/billing/billStatus.js:4`, `BillsTab.jsx:17,79`, `BillPage.jsx:52-67,91,176,249`, `IssueDialog.jsx:21,37,44`, `OrderMoneyPanel.jsx:72,80`, `billingApi.js` (add `quotationPdfUrl(id)`), `PdfButtons.jsx` (a "Download quotation" button for drafts)
- Test: `apps/web/src/features/billing/bill.test.jsx`, `bills.test.jsx`, `apps/web/src/components/components.test.jsx`

**Interfaces:**
- Consumes: Task 2 `invoice.quotation`, Task 5 route.

Copy: page title `Quotation <number>`; under it `Date <dd/mm/yyyy> · Valid until` with an editable date input saving `validUntil`; issue dialog title "Finalize & bill", body `Finalize this quotation and issue the bill for {total}? It gets a bill number and cannot be changed after this.`, button "Finalize & bill", done title "Bill issued"; issued bill page shows "From quotation <number>" when present. Apply every rename in Global Constraints.

- [ ] **Step 1: Write failing tests:** draft badge reads "Quotation"; bills filter tab reads "Quotations"; order panel button "Create quotation"/"Open quotation"; bill page heading `Quotation V/QO/2627/0001`; "Download quotation" opens `/v1/billing/invoices/<id>/quotation.pdf`; changing Valid until sends `validUntil`; issue button reads "Finalize & bill". Update existing tests that assert the old copy.
- [ ] **Step 2: Run** `npm test --workspace apps/web -- billing components` — FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test` (whole repo) — PASS; `npm run lint` if present — clean.
- [ ] **Step 5: Commit** `feat(web): drafts become quotations you can download and finalize (M10 Task 7)`

### Finish

- [ ] Full `npm test` green; e2e `apps/e2e/tests/order-to-payment.spec.js` updated for the renamed buttons and passing.
- [ ] Merge `m10-quotations` into `develop` with `--no-ff`. No deploy (parked for go-live). Migration `002` runs with `cli/migrate.js` on the next deploy — the same run that must first clean the duplicate `reportRuns` (on hold).
