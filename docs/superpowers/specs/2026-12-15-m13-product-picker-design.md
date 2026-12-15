# M13 — Product picker on garments

Date: 2026-12-15 · Status: approved by the owner ("okay", "proceed") with the decisions below. Calls marked *Call* are the builder's.

## Intent

Products are what the shop sells (for example "Padded Blouse", "Corset Blouse"). Several products can share one garment type (Blouse), because the type drives measurements and production time, while the product drives the bill item, HSN and GST. Today a garment type can have only one product, so variants cannot be billed correctly.

## Decisions

- **Order creation:** staff choose the garment type and, as well, the product (optional for now — *Call*: required when the type has products; no product → the bill cannot be issued until one is set).
- **Product list:** only active products linked to the garment's type. No product is pre-selected when more than one matches. When exactly one matches, it is pre-selected (owner's rule covers only multiple products).
- **Designer:** may change the product on a garment until its bill is issued (designers already edit garments through `PATCH /v1/garments/:id`).
- **Bill:** a garment line bills as the garment's product. Staff can change the product on a draft bill, limited to products of that garment's type.
- **Issue:** already refused when a line has no item (`ITEM_REQUIRED`); unchanged.
- **Rule removed:** one active product per garment type. The rule stays for extra charges (`chargeFor`).

## Non-goals

- No change to price: the bill line rate stays the agreed price on the garment.
- No new permission for designers to see bills or prices.
- Footwear and saree services are handled by the owner adding garment types; not in this milestone.

## Approaches considered

1. Product picked on the draft bill line by designers (approved first; needed a bill permission for designers and a bill screen they cannot open). Rejected by the owner in favour of 2.
2. **Product on the garment, chosen by staff at order creation and changed by designers before billing** (chosen).
3. Tax on the garment type instead of products (rejected: non-garment charges and mixed-tax types still need products).

## Design

**Data.** `Garment.catalogItemId` already exists (default null) and billing already reads it first. No migration.

**Validation (`catalog/service.js`).**
- `assertProductForType(branchId, itemId, type)`: the item exists in the branch, is active, has kind `garment` or `stitching_service`, and lists `type` in `garmentTypes`. Otherwise a 422 `PRODUCT_NOT_FOR_TYPE`.
- `productsForGarmentType(branchId, type)`: active products with that type, returned as `{ id, name, unit }` only (no prices, no tax).
- `itemForGarmentType` returns the item only when exactly one active product matches; otherwise `null`. Callers (`invoices.js` proposeLines, `payments.js`) then leave the line unlinked, and issue refuses it.
- `assertMappingFree` stops checking garment types; it still checks `chargeFor`.

**Orders.**
- `garmentInputSchema` gains `catalogItemId: objectId.nullable().default(null)`.
- `checkGarmentInputs` calls `assertProductForType` when `catalogItemId` is set.
- `garmentPatchSchema` gains `catalogItemId` (nullable). `DESIGNER_FIELDS` gains `catalogItemId`. `updateGarment` checks `assertProductForType` when it is set, and refuses the change (409 `BILL_ISSUED`) when an issued or cancelled-not-replaced bill line references the garment.

**Bills.**
- `updateDraft`: a garment line's `itemId` must be a product for that garment's type (422 otherwise). Manual lines are unchanged.
- Garment line's product from the garment's `catalogItemId`, else `itemForGarmentType` (single match only).

**Web.**
- Order form (`GarmentsStep`): a Product select, filled from `GET /v1/catalog/products-for-type?type=`. Shown when the type has products. Pre-selected only when exactly one.
- Garment panel (production): the same select for designers and staff; saves through the garment patch.
- Draft bill (`BillLines`): the "Billed as" options for garment lines are limited to products for that line's type.

**Permissions.** `GET /v1/catalog/products-for-type` needs `orders.write` or `production.update`.

## Tests (summary)

- Shared: `garmentInputSchema` accepts `catalogItemId`; patch schema accepts it.
- Catalog: products-for-type returns active matching products only; `assertProductForType` rejects a wrong type and an inactive item; `assertMappingFree` allows two products with the same type.
- Billing: a garment with one product bills as it; with two and none chosen, the line is unlinked and issue refuses (`ITEM_REQUIRED`); the draft refuses a product for another type.
- Orders: create with a product stores it; designer patch changes it before the bill; after issue, refused.
- Web: the order form shows products for the chosen type, pre-selects only a single match, and posts `catalogItemId`; the bill line picker is filtered.

## Open for the owner

- Should the product be required at order creation for types that have products? (Built as optional with the issue block as the backstop, unless told otherwise.)
