import { Router } from 'express';
import { z } from 'zod';
import { catalogItemPatchSchema, catalogItemSchema, ITEM_KINDS } from '@vs/shared/schemas/catalog.js';
import { garmentTypeKey } from '@vs/shared/schemas/settings.js';
import { actorFrom, requireAnyPermission, requirePermission } from '../../core/auth/middleware.js';
import { validate, versioned } from '../../core/validate.js';
import { createItem, getItem, listItems, listItemsPage, productsForGarmentType, updateItem } from './service.js';

export function toItemJson(item) {
  return {
    id: String(item._id),
    name: item.name,
    kind: item.kind,
    supplyType: item.supplyType,
    hsnSac: item.hsnSac,
    unit: item.unit,
    defaultPrice: item.defaultPrice,
    gstSlabs: item.gstSlabs.map((s) => ({ upToUnitPrice: s.upToUnitPrice, rateBp: s.rateBp })),
    garmentTypes: [...item.garmentTypes],
    chargeFor: item.chargeFor ?? null,
    stockItemId: item.stockItemId ? String(item.stockItemId) : null,
    active: item.active,
    version: item.__v,
  };
}

const productsQuery = z.strictObject({ type: garmentTypeKey });

const pageQuery = z.strictObject({
  active: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  kind: z.enum(ITEM_KINDS).optional(),
  q: z.string().trim().max(100).optional(),
  cursor: z.string().max(500).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

const listQuery = z.strictObject({
  active: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  kind: z.enum(ITEM_KINDS).optional(),
  q: z.string().trim().max(100).optional(),
});

export function catalogRouter() {
  const router = Router();

  // Prices are read by staff who see money, and by designers making quotations and bills.
  router.get('/items', requireAnyPermission('money.view', 'billing.draft'), validate({ query: listQuery }), async (req, res) => {
    res.json({ items: (await listItems(req.user.branchId, req.validatedQuery)).map(toItemJson) });
  });

  // The price list, a page at a time (name order), searched and filtered on the server.
  router.get('/items/page', requireAnyPermission('money.view', 'billing.draft'), validate({ query: pageQuery }), async (req, res) => {
    const { items, nextCursor } = await listItemsPage(req.user.branchId, req.validatedQuery);
    res.json({ items: items.map(toItemJson), nextCursor });
  });

  // One item, for the bill and price-list lines that name it (their GST and HSN/SAC come with it).
  router.get('/items/:id', requireAnyPermission('money.view', 'billing.draft'), async (req, res) => {
    res.json(toItemJson(await getItem(req.user.branchId, req.params.id)));
  });

  // The products a garment of this type can be billed as: names and units only, no prices or tax.
  router.get(
    '/products-for-type',
    requireAnyPermission('orders.write', 'production.update'),
    validate({ query: productsQuery }),
    async (req, res) => {
      res.json({ products: await productsForGarmentType(req.user.branchId, req.validatedQuery.type) });
    },
  );

  router.post('/items', requirePermission('catalog.manage'), validate({ body: catalogItemSchema }), async (req, res) => {
    res.status(201).json(toItemJson(await createItem(req.user.branchId, req.body, actorFrom(req))));
  });

  router.patch(
    '/items/:id',
    requirePermission('catalog.manage'),
    validate({ body: versioned(catalogItemPatchSchema) }),
    async (req, res) => {
      res.json(toItemJson(await updateItem(req.user.branchId, req.params.id, req.body, actorFrom(req))));
    },
  );

  return router;
}
