# Quotations, bank/PAN settings and the Vastra Sanskara document design

Date: 2026-12-01 · Status: awaiting approval

## Intent

The owner wants every customer-facing PDF to look like the Vastra Sanskara design (`vs_inv.jpeg`):
gold border with corner flourishes, logo panel, navy serif business name, beige item rows, terms,
bank details and a signature box. They also want a quotation step: after an order is placed, staff
press a button to create a quotation prefilled from the order, edit it any time, download it, and
when the customer agrees, finalize it, which issues the GST bill straight away.

## Decisions (made by the owner)

- **Quotation = the existing draft bill (approach A).** No new document type. An invoice in
  `status: 'draft'` is shown everywhere in the UI as a "Quotation". Code identifiers (`draft`,
  `createDraftFromOrder`, `issueInvoice`, routes, collections) keep their names; only what users
  see changes.
- **Created manually** from the order ("Create quotation"), prefilled with the order's unbilled
  items exactly as "Create bill" does today. Staff can edit description, price, quantity, discount
  and add lines; every line stays tied to a price-list item (today's draft rules).
- **Finalizing issues the GST bill immediately** (today's issue flow, renamed "Finalize & bill").
- **Bills keep GST detail** in the new look: simple item rows like the sample, plus a compact
  HSN-wise tax block (taxable, CGST/SGST or IGST) above the total. Quotations show no tax block.
- **Branch settings get PAN and bank details**; PDFs use the logo already uploaded in settings.

## Approaches considered

- **A. Quotation is the draft bill, renamed and extended (chosen).** Reuses tested line editing,
  price-list checks, GST calculation and issuing. Trade-off: one open quotation per order (the
  existing one-draft-per-order index); history is its latest version only.
- **B. Separate quotation document** with its own statuses and many per order. Rejected: about
  twice the work and a second copy of line-editing logic to keep in step.

## What changes

### 1. Branch settings (API `modules/branches`, web `settings/BusinessTab.jsx`)
New branch fields, edited in Settings → Business:
- `pan` (validated `AAAAA9999A`, optional)
- `bank`: `{ accountName, accountNumber, ifsc (validated AAAA0XXXXXX), bankName }`, all optional
- `invoiceTerms`: multi-line text (default: the two lines in the sample)
- `signatureKey`: optional image upload, same upload path as the logo (`branch_logo`-style purpose)
- `prefixes.quotation` (default `V/QO`) and settings `quotationValidityDays` (default 7)

`sellerSnapshot` copies `pan`, `bank`, `invoiceTerms`, `signatureKey` so issued documents print
what was true when issued.

### 2. Quotation fields on drafts (API `modules/billing`)
- When a draft is created (from an order or blank), it gets `quotation: { number, date, validUntil }`:
  number from `takeDocumentNumber` with doc type `quotation` (its own series per financial year;
  gaps are fine, it is not a GST document), date = today (IST), validUntil = date + validity days.
- `validUntil` is editable on the draft; number and date are not.
- On issue, `quotation` is kept on the issued bill (so the bill shows which quotation it came from).
- Existing drafts get a quotation number through a numbered migration, oldest first.
- New route `GET /v1/invoices/:id/quotation.pdf`: only for drafts; renders on demand from the
  draft's current lines and computed totals; not stored, not hash-checked.

### 3. The document design (API `modules/billing/pdfLayouts.js`, `core/pdf/render.js`)
One shared frame for all six layouts (quotation, invoice, credit note, receipt, receipt voucher,
refund): gold page border with corner ornaments, logo panel (branch logo), serif navy legal name,
PAN · GSTIN, phone, email, address, document title top-right, a details band (number, date,
second date, HSN when all lines share one), Bill To / Ship To (Ship To = the customer; there is no
separate shipping address) with Place of Supply, beige-header item table with description under
the item name, subtotal band, total and amount in words, terms, bank details, signature box
(signature image if uploaded, else blank space) with the legal name.
- Invoice / credit note / receipt voucher: add the compact tax block above the total, and the
  GST-required lines (Original for recipient, reverse charge, credit note's "against bill").
- Receipt / refund: same frame; body is the existing detail rows and big amount.
- A serif font (Noto Serif, SIL OFL) is added to `assets/fonts` for the name.
- Already-issued PDFs are not regenerated (their stored hashes are checked by "check records");
  only PDFs rendered from now on use the new design.

### 4. Display names (web)
"Draft" → "Quotation" in badges, lists, tabs and the bill page; "Create bill" → "Create
quotation"; "Issue bill" → "Finalize & bill"; drafts list → "Quotations". The bill page for a
draft gets a "Download quotation" button and shows quotation number, date and valid-until.

## Non-goals

- Multiple quotations per order, revision history, sent/accepted/expired statuses, auto-expiry.
- Emailing or WhatsApp-sending the quotation.
- Checking advances against the quotation (advances keep using the order estimate).
- Re-rendering bills issued before this change. Renaming code identifiers.

## Left to the builder

Exact ornament drawing (vector, in pdfmake), spacing and colours matched to the sample; quotation
number format via the existing `formatDocumentNumber`; test split. All work test-first.
