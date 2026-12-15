# M13 Product Picker Implementation Plan

> **For agentic workers:** executed natively in this session (see the execution note at the end). Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Staff choose a product (price-list item) for each garment when creating an order, from the products linked to the garment type. Designers can change it until the bill is issued. Bill lines use the garment's product. Several products may share one garment type.

**Architecture:** The garment already stores `catalogItemId` and billing already prefers it. The work adds the input and validation, relaxes the one-product-per-type rule, adds a product list endpoint, and adds a product field to the order form, the garment editor and the bill's garment lines.

**Tech Stack:** Node/Express/Mongoose API, Zod shared schemas, React/Mantine web, Vitest (API with MongoDB in memory, web with MSW).

**Spec:** `docs/superpowers/specs/2026-12-15-m13-product-picker-design.md`

## Global Constraints

- Only the price list item and the garment type link a garment to billing; no price comes from the product (the agreed price on the order stays the rate).
- Designers never see prices, tax, or bills; the product list returns `id`, `name`, `unit` only.
- Issue keeps refusing lines without an item (`ITEM_REQUIRED`), unchanged.

## Tasks

### Task 1: Catalog rules
- Files: `apps/api/src/modules/catalog/service.js`, `apps/api/src/modules/catalog/routes.js`, `apps/api/test/catalog.test.js`
- `assertMappingFree` checks only extra charges; `itemForGarmentType` returns the item only when exactly one active product matches; `productsForGarmentType(branchId, type)`; `productForType(branchId, itemId, type, session)` and `assertProductForType` (422 `PRODUCT_NOT_FOR_TYPE`).
- Route `GET /v1/catalog/products-for-type?type=` (orders.write or production.update).
- Tests: several products share a type; fallback only with one match; inactive products not listed.

### Task 2: Order and garment input
- Files: `packages/shared/src/schemas/orders.js`, `apps/api/src/modules/orders/service.js`, `apps/api/src/modules/orders/garments.js`, `apps/api/src/modules/orders/routes.js`
- `garmentInputSchema.catalogItemId` (nullable, default null); `garmentPatchSchema.catalogItemId`.
- Order creation rejects a product not linked to the garment type (400 with path `garments.N.catalogItemId`).
- Designers may patch `catalogItemId` (added to designer fields); changing it is refused with 409 `BILL_ISSUED` once an issued bill carries the garment.
- Garment JSON returns `catalogItemId`.
- Tests: `apps/api/test/product-picker.test.js`.

### Task 3: Bills
- Files: `apps/api/src/modules/billing/invoices.js`
- Draft update refuses a garment line whose product is not linked to that garment's type (400 `lines.N.itemId`).
- Draft view adds `garmentType` to garment lines (used by the bill picker).
- Tests: `product-picker.test.js` (bill fills from the garment's product; no default with several; single match used).

### Task 4: Web order form, garment editor and bill picker
- Files: `apps/web/src/features/catalog/catalogApi.js`, `apps/web/src/features/orders/ProductField.jsx` (new), `apps/web/src/features/orders/new/GarmentsStep.jsx`, `apps/web/src/features/orders/NewOrderPage.jsx`, `apps/web/src/features/orders/GarmentEditor.jsx`, `apps/web/src/features/billing/BillLines.jsx`
- Product field pre-selects only when exactly one product matches; it clears when the type changes.
- Garment editor sends `catalogItemId` when changed.
- Bill garment lines list only products for their type.
- Tests: `apps/web/src/features/orders/productField.test.jsx`.

### Task 5: Permission table and import
- Files: `apps/api/test/billing-permissions.test.js`, `apps/api/test/imports-kinds.test.js`
- Permission table lists the products route (designers allowed by design); the import test now expects several price-list rows to share a garment type.

## Execution note

Executed natively in the worktree `vs-m13` on branch `m13-product-picker` (from `develop`), following the milestone rules: one branch, commits named with the milestone and task, merged into `develop` with `--no-ff` after the test suites pass.

## Review focus (checked)

- A garment type with no product: order still saves; the bill line is unlinked and issue refuses it.
- Product change after issue: refused (409 `BILL_ISSUED`).
- Designer reading prices: product list has no prices or tax.
