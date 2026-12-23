import { test, expect } from 'vitest';
import { addDaysYmd } from '@vs/shared';
import { useTestDb } from './helpers/db.js';
import { buildTestApp } from './helpers/app.js';
import { billingHelpers } from './helpers/billing.js';
import { today } from './helpers/production.js';

useTestDb();
const app = buildTestApp();
const { world, draftFor, issue } = billingHelpers(app);

test('a designer makes, reads and issues a quotation for an order they take', async () => {
  const w = await world();
  const order = await w.takeOrder({ designer: w.d1 });
  const draft = await draftFor(order, w.d1);
  expect(draft.status).toBe('draft');

  expect((await w.d1.agent.get(`/v1/billing/invoices/${draft.id}`)).status).toBe(200);
  expect((await w.d1.agent.get(`/v1/billing/invoices/${draft.id}/quotation.pdf`)).status).toBe(200);

  const r = await issue(w.d1, draft);
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  expect(r.body.invoice.status).toBe('issued');
});

test('a designer cannot open an issued bill', async () => {
  const w = await world();
  const order = await w.takeOrder({ designer: w.d1 });
  const issued = (await issue(w.ops, await draftFor(order, w.ops))).body.invoice;
  expect((await w.d1.agent.get(`/v1/billing/invoices/${issued.id}`)).status).toBe(403);
});

test('a designer cannot bill, read or issue an order taken by someone else', async () => {
  const w = await world();
  const theirs = await w.takeOrder({ designer: w.d2 });
  const refused = await w.d1.agent.post('/v1/billing/invoices/from-order').send({ orderId: theirs.id });
  expect(refused.status).toBe(403);

  const draft = await draftFor(theirs, w.ops);
  expect((await w.d1.agent.get(`/v1/billing/invoices/${draft.id}`)).status).toBe(403);
  expect((await w.d1.agent.get(`/v1/billing/invoices/${draft.id}/quotation.pdf`)).status).toBe(403);
  expect((await issue(w.d1, draft)).status).toBe(403);
  expect((await w.d1.agent.delete(`/v1/billing/invoices/${draft.id}`)).status).toBe(403);
});

test('a designer cannot make a blank bill for a customer', async () => {
  const w = await world();
  const r = await w.d1.agent.post('/v1/billing/invoices').send({ customerId: w.customerId });
  expect(r.status).toBe(403);
});

test('a designer takes an order as its designer, whoever is named, and cannot edit orders', async () => {
  const w = await world();
  const r = await w.d1.agent.post('/v1/orders').set('Idempotency-Key', 'take-designer-1').send({
    customerId: w.customerId,
    designerId: String(w.d2.user._id),
    pickupDate: addDaysYmd(today(), 40),
    priority: 'normal',
    garments: [{ type: 'blouse', description: 'Blouse', agreedPrice: 450000, quantity: 1 }],
  });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  expect(r.body.designer.id).toBe(String(w.d1.user._id));

  expect((await w.d1.agent.patch(`/v1/orders/${r.body.id}`).send({})).status).toBe(403);
  expect((await w.d1.agent.post(`/v1/orders/${r.body.id}/cancel`).send({ reason: 'x' })).status).toBe(403);
});
