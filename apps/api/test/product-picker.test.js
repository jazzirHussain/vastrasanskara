import { test, expect } from 'vitest';
import mongoose from 'mongoose';
import { addDaysYmd, istDate } from '@vs/shared';
import { useTestDb } from './helpers/db.js';
import { buildTestApp, loginAs } from './helpers/app.js';
import { clock } from '../src/clock.js';
import { Invoice } from '../src/modules/billing/model.js';

useTestDb();
const app = buildTestApp();
const FROM_ORDER = '/v1/billing/invoices/from-order';
const SLABS = [{ upToUnitPrice: 100000, rateBp: 500 }, { upToUnitPrice: null, rateBp: 1200 }];
const product = (name, garmentTypes = ['blouse']) => ({
  name, kind: 'stitching_service', supplyType: 'service', hsnSac: '998822', gstSlabs: SLABS, garmentTypes,
});

let keys = 0;
const today = () => istDate(clock.now());
const garmentLine = (invoice) => invoice.lines.find((l) => l.source === 'garment');

async function world() {
  const admin = await loginAs(app, { roles: ['admin'] });
  const ops = await loginAs(app, { roles: ['operations'] });
  const designer = await loginAs(app, { roles: ['designer'] });
  const padded = (await admin.agent.post('/v1/catalog/items').send(product('Padded Blouse'))).body;
  const corset = (await admin.agent.post('/v1/catalog/items').send(product('Corset Blouse'))).body;
  const kurta = (await admin.agent.post('/v1/catalog/items').send(product('Kurta', ['kurta']))).body;
  const customerId = (await ops.agent.post('/v1/customers').send({ name: 'Asha', phone: '9876543210' })).body.id;
  const createOrder = (garment = {}) =>
    ops.agent.post('/v1/orders').set('Idempotency-Key', `p${++keys}`).send({
      customerId,
      designerId: String(designer.user._id),
      pickupDate: addDaysYmd(today(), 45),
      garments: [{ type: 'blouse', description: 'Blouse', agreedPrice: 450000, ...garment }],
    });
  return { admin, ops, designer, padded, corset, kurta, createOrder };
}

test('staff choose a product for the garment type when creating the order', async () => {
  const { createOrder, padded, kurta } = await world();
  const r = await createOrder({ catalogItemId: padded.id });
  expect(r.status).toBe(201);
  expect(r.body.garments[0].catalogItemId).toBe(padded.id);
  const wrong = await createOrder({ catalogItemId: kurta.id });
  expect(wrong.status).toBe(400);
  expect(wrong.body.error.details).toEqual([{ path: 'garments.0.catalogItemId', message: 'Choose a product for this garment type' }]);
});

test('a designer changes the product on a garment before billing, within its type only', async () => {
  const { createOrder, designer, corset, kurta } = await world();
  const garment = (await createOrder({})).body.garments[0];
  const set = await designer.agent.patch(`/v1/garments/${garment.id}`).send({ version: 0, catalogItemId: corset.id });
  expect(set.status).toBe(200);
  expect(set.body.catalogItemId).toBe(corset.id);
  expect((await designer.agent.patch(`/v1/garments/${garment.id}`).send({ version: 1, catalogItemId: kurta.id })).status).toBe(422);
  const cleared = await designer.agent.patch(`/v1/garments/${garment.id}`).send({ version: 1, catalogItemId: null });
  expect(cleared.status).toBe(200);
  expect(cleared.body.catalogItemId).toBeNull();
});

test('a draft bill bills the garment as its product, and nothing is picked when several products match', async () => {
  const { ops, createOrder, corset } = await world();
  const plain = (await createOrder({})).body;
  const unlinked = (await ops.agent.post(FROM_ORDER).send({ orderId: plain.id })).body.invoice;
  expect(garmentLine(unlinked).itemId).toBeNull();
  const chosen = (await createOrder({ catalogItemId: corset.id })).body;
  const draft = (await ops.agent.post(FROM_ORDER).send({ orderId: chosen.id })).body.invoice;
  expect(garmentLine(draft).itemId).toBe(corset.id);
  expect(garmentLine(draft).garmentType).toBe('blouse');
});

test('a garment whose type has exactly one product bills as that product', async () => {
  const { ops, createOrder, kurta } = await world();
  const order = (await createOrder({ type: 'kurta' })).body;
  const draft = (await ops.agent.post(FROM_ORDER).send({ orderId: order.id })).body.invoice;
  expect(garmentLine(draft).itemId).toBe(kurta.id);
});

test('a draft bill refuses a garment line billed as a product of another type', async () => {
  const { ops, createOrder, kurta } = await world();
  const order = (await createOrder({})).body;
  const draft = (await ops.agent.post(FROM_ORDER).send({ orderId: order.id })).body.invoice;
  const line = garmentLine(draft);
  const r = await ops.agent.put(`/v1/billing/invoices/${draft.id}`).send({
    version: draft.version,
    lines: [{
      key: line.key, source: line.source, itemId: kurta.id, garmentId: line.garmentId, stageEventId: null,
      description: line.description, quantity: line.quantity, rate: line.rate, discount: 0, discountReason: '',
    }],
    invoiceDiscount: null,
    notes: '',
  });
  expect(r.status).toBe(400);
  expect(r.body.error.details).toEqual([{ path: 'lines.0.itemId', message: 'Choose a product for this garment type' }]);
});

test('the product of a garment cannot change once an issued bill carries it', async () => {
  const { ops, designer, createOrder, corset, padded } = await world();
  const order = (await createOrder({ catalogItemId: padded.id })).body;
  const garment = order.garments[0];
  const draft = (await ops.agent.post(FROM_ORDER).send({ orderId: order.id })).body.invoice;
  // Mark the bill issued directly: issuing is covered by the billing tests.
  await Invoice.collection.updateOne(
    { _id: new mongoose.Types.ObjectId(draft.id) },
    { $set: { status: 'issued', garmentIds: [new mongoose.Types.ObjectId(garment.id)] } },
  );
  const r = await designer.agent.patch(`/v1/garments/${garment.id}`).send({ version: 0, catalogItemId: corset.id });
  expect(r.status).toBe(409);
  expect(r.body.error.code).toBe('BILL_ISSUED');
});
