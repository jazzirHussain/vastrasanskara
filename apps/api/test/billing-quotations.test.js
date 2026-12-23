import { test, expect, afterEach, vi } from 'vitest';
import mongoose from 'mongoose';
import { useTestDb } from './helpers/db.js';
import { buildTestApp } from './helpers/app.js';
import { billingHelpers } from './helpers/billing.js';
import { clock } from '../src/clock.js';
import { Branch, DEFAULT_INVOICE_TERMS } from '../src/modules/branches/model.js';
import { Invoice } from '../src/modules/billing/model.js';
import { sellerSnapshot } from '../src/modules/billing/documents.js';
import { quotationSnapshot } from '../src/modules/billing/invoices.js';
import { documentDefinition } from '../src/modules/billing/pdfLayouts.js';
import { Settings } from '../src/modules/settings/model.js';
import migration from '../src/migrations/002-quotation-numbers.js';

useTestDb();
const app = buildTestApp();
const { world, draftFor, issue } = billingHelpers(app);

afterEach(() => vi.restoreAllMocks());

const freeze = (iso = '2026-10-15T06:00:00Z') => vi.spyOn(clock, 'now').mockReturnValue(new Date(iso));
const branchIdOf = async () => (await Branch.findOne())._id;
const counterValue = async () =>
  (await mongoose.connection.collection('counters').findOne({ _id: `doc:${await branchIdOf()}:quotation:2627` }))?.value ?? 0;
const lineBody = (l) => ({
  key: l.key, source: l.source, itemId: l.itemId, garmentId: l.garmentId, stageEventId: l.stageEventId,
  description: l.description, quantity: l.quantity, rate: l.rate, discount: l.discount, discountReason: l.discountReason,
});
const put = (who, invoice, over) =>
  who.agent.put(`/v1/billing/invoices/${invoice.id}`).send({
    version: invoice.version, lines: invoice.lines.map(lineBody), invoiceDiscount: null, notes: '', ...over,
  });

test('a draft from an order gets a quotation number, date and validity; the next order the next number', async () => {
  const { takeOrder } = await world();
  freeze();
  const first = await draftFor(await takeOrder());
  expect(first.quotation).toEqual({ number: 'V/QO/2627/0001', date: '2026-10-15', validUntil: '2026-10-22' });
  const second = await draftFor(await takeOrder());
  expect(second.quotation.number).toBe('V/QO/2627/0002');
});

test('reopening the order draft does not take a new number', async () => {
  const { takeOrder } = await world();
  freeze();
  const order = await takeOrder();
  await draftFor(order);
  const again = await draftFor(order);
  expect(again.quotation.number).toBe('V/QO/2627/0001');
  expect(await counterValue()).toBe(1);
});

test('a blank draft also gets a number', async () => {
  const { ops, customerId } = await world();
  freeze();
  const r = await ops.agent.post('/v1/billing/invoices').send({ customerId });
  expect(r.status).toBe(201);
  expect(r.body.invoice.quotation.number).toBe('V/QO/2627/0001');
});

test('an order with nothing to bill leaves the counter unchanged', async () => {
  const { ops, takeOrder } = await world();
  freeze();
  const order = await takeOrder();
  await Invoice.create({
    branchId: await branchIdOf(), customerId: order.customer.id, orderId: order.id, status: 'issued',
    number: 'INV/2627/0001', fyCode: '2627', date: '2026-10-15', month: '2026-10', snapshot: { lines: [] },
    garmentIds: order.garments.map((g) => g.id),
    totals: { gross: 0, discount: 0, taxable: 0, cgst: 0, sgst: 0, igst: 0, tax: 0, roundOff: 0, total: 0 },
    settlement: { advanceApplied: 0, paid: 0, credited: 0, balance: 0 },
  });
  const r = await ops.agent.post('/v1/billing/invoices/from-order').send({ orderId: order.id });
  expect([r.status, r.body.error.code]).toEqual([422, 'NOTHING_TO_BILL']);
  expect(await counterValue()).toBe(0);
});

test('two creations at once give one draft and use one number', async () => {
  const { ops, takeOrder } = await world();
  freeze();
  const order = await takeOrder();
  const [a, b] = await Promise.all(
    [1, 2].map(() => ops.agent.post('/v1/billing/invoices/from-order').send({ orderId: order.id })),
  );
  expect([a.status, b.status].every((s) => s === 200 || s === 201)).toBe(true);
  expect(a.body.invoice.id).toBe(b.body.invoice.id);
  expect(await counterValue()).toBe(1);
});

test('the validity can be changed on the draft, but not to before the quotation date', async () => {
  const { ops, takeOrder } = await world();
  freeze();
  const draft = await draftFor(await takeOrder());
  const saved = await put(ops, draft, { validUntil: '2026-10-30' });
  expect(saved.status, JSON.stringify(saved.body)).toBe(200);
  expect(saved.body.invoice.quotation.validUntil).toBe('2026-10-30');
  const kept = await put(ops, saved.body.invoice, {});
  expect(kept.body.invoice.quotation.validUntil).toBe('2026-10-30');
  const bad = await put(ops, kept.body.invoice, { validUntil: '2026-10-14' });
  expect([bad.status, bad.body.error.details[0].path]).toEqual([400, 'validUntil']);
});

test('issuing keeps the quotation and fixes it in the snapshot', async () => {
  const { ops, takeOrder } = await world();
  freeze();
  const draft = await draftFor(await takeOrder());
  const r = await issue(ops, draft);
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  expect(r.body.invoice.quotation.number).toBe('V/QO/2627/0001');
  const stored = await Invoice.findById(r.body.invoice.id).lean();
  expect(stored.snapshot.quotation).toEqual({ number: 'V/QO/2627/0001', date: '2026-10-15' });
  expect(stored.quotation.number).toBe('V/QO/2627/0001');
});

test('quotationValidityDays from settings sets the validity', async () => {
  const { takeOrder } = await world();
  await Settings.updateOne({ branchId: await branchIdOf() }, { $set: { 'values.quotationValidityDays': 14 } }, { upsert: true });
  freeze();
  const draft = await draftFor(await takeOrder());
  expect(draft.quotation.validUntil).toBe('2026-10-29');
});

test('a branch saved before the quotation prefix existed still numbers quotations', async () => {
  const { takeOrder } = await world();
  await Branch.collection.updateOne({}, { $unset: { 'prefixes.quotation': '' } });
  freeze();
  const draft = await draftFor(await takeOrder());
  expect(draft.quotation.number).toBe('V/QO/2627/0001');
});

test('the seller snapshot falls back to the default terms only when none were ever saved', () => {
  const base = { name: 'n', legalName: 'l', stateCode: '29' };
  expect(sellerSnapshot({ ...base }).invoiceTerms).toBe(DEFAULT_INVOICE_TERMS);
  expect(sellerSnapshot({ ...base, invoiceTerms: null }).invoiceTerms).toBe(DEFAULT_INVOICE_TERMS);
  expect(sellerSnapshot({ ...base, invoiceTerms: '' }).invoiceTerms).toBe('');
  expect(sellerSnapshot({ ...base, invoiceTerms: 'Custom' }).invoiceTerms).toBe('Custom');
});

test('the migration numbers existing drafts by creation time, once, and leaves issued bills alone', async () => {
  const { takeOrder } = await world();
  const branchId = await branchIdOf();
  const order = await takeOrder();
  const customerId = new mongoose.Types.ObjectId(order.customer.id);
  const mk = (createdAt, extra = {}) =>
    Invoice.collection.insertOne({
      type: 'invoice', branchId, customerId, orderId: null,
      status: 'draft', draft: { lines: [] }, createdAt: new Date(createdAt), __v: 0, ...extra,
    });
  const late = await mk('2026-10-20T06:00:00Z');
  const early = await mk('2026-10-10T06:00:00Z');
  const issued = await mk('2026-10-05T06:00:00Z', { status: 'issued', number: 'INV/2627/0009' });
  const db = mongoose.connection.db;
  await migration.up(db);
  const get = (r) => db.collection('billingDocuments').findOne({ _id: r.insertedId });
  expect((await get(early)).quotation).toMatchObject({ number: 'V/QO/2627/0001', date: '2026-10-10', validUntil: '2026-10-17' });
  expect((await get(late)).quotation).toMatchObject({ number: 'V/QO/2627/0002', date: '2026-10-20' });
  expect((await get(issued)).quotation ?? null).toBeNull();
  const snapshot = JSON.stringify([await get(early), await get(late)]);
  await migration.up(db);
  expect(JSON.stringify([await get(early), await get(late)])).toBe(snapshot);
  expect(await counterValue()).toBe(2);
});

// --- The quotation PDF -------------------------------------------------------------------------

const binary = (res, cb) => {
  const chunks = [];
  res.on('data', (c) => chunks.push(c));
  res.on('end', () => cb(null, Buffer.concat(chunks)));
};
const getPdf = (who, invoice) => who.agent.get(`/v1/billing/invoices/${invoice.id}/quotation.pdf`).buffer(true).parse(binary);

test('a draft downloads as a quotation PDF named after its number, and nothing is stored', async () => {
  const { ops, takeOrder } = await world();
  freeze();
  const invoice = await draftFor(await takeOrder());
  const before = await Invoice.findById(invoice.id).lean();
  const r = await getPdf(ops, invoice);
  expect(r.status).toBe(200);
  expect(r.headers['content-type']).toMatch(/application\/pdf/);
  expect(r.headers['content-disposition']).toBe('attachment; filename="V-QO-2627-0001.pdf"');
  expect(r.body.subarray(0, 4).toString()).toBe('%PDF');
  expect(await Invoice.findById(invoice.id).lean()).toEqual(before);
  expect(await mongoose.connection.collection('billingDocuments').countDocuments({ 'pdf.key': { $exists: true, $ne: null } })).toBe(0);
});

test('the quotation snapshot prints as QUOTATION with an expiry date and no tax split', async () => {
  const { takeOrder } = await world();
  freeze();
  const invoice = await draftFor(await takeOrder());
  const snapshot = await quotationSnapshot(await branchIdOf(), invoice.id);
  expect(snapshot).toMatchObject({ docType: 'quotation', title: 'Quotation', number: 'V/QO/2627/0001', date: '2026-10-15', validUntil: '2026-10-22' });
  expect(snapshot.totals.total).toBeGreaterThan(0);
  const def = JSON.stringify(documentDefinition(snapshot));
  for (const s of ['QUOTATION', 'Quotation No.', 'Expiry Date', '22/10/2026', 'Total Amount']) expect(def).toContain(s);
  for (const s of ['CGST', 'SGST', 'IGST', 'HSN/SAC']) expect(def).not.toContain(s);
});

test('an issued bill has no quotation PDF', async () => {
  const { ops, takeOrder } = await world();
  freeze();
  const invoice = await draftFor(await takeOrder());
  expect((await issue(ops, invoice)).status).toBe(201);
  const r = await ops.agent.get(`/v1/billing/invoices/${invoice.id}/quotation.pdf`);
  expect([r.status, r.body.error.code]).toEqual([404, 'NOT_FOUND']);
});

test('a draft with a line that has no price-list item cannot be printed yet', async () => {
  const { ops, takeOrder } = await world();
  freeze();
  const invoice = await draftFor(await takeOrder());
  const r1 = await put(ops, invoice, { lines: invoice.lines.map((l) => ({ ...lineBody(l), itemId: null })) });
  expect(r1.status, JSON.stringify(r1.body)).toBe(200);
  const r = await ops.agent.get(`/v1/billing/invoices/${invoice.id}/quotation.pdf`);
  expect([r.status, r.body.error.code]).toEqual([409, 'QUOTATION_INCOMPLETE']);
});

test('a designer downloads the quotation of their own order, not of another designer\'s', async () => {
  const { d1, d2, takeOrder } = await world();
  freeze();
  const invoice = await draftFor(await takeOrder({ designer: d1 }));
  expect((await d1.agent.get(`/v1/billing/invoices/${invoice.id}/quotation.pdf`)).status).toBe(200);
  expect((await d2.agent.get(`/v1/billing/invoices/${invoice.id}/quotation.pdf`)).status).toBe(403);
});

test('the bills list carries the quotation of a draft row', async () => {
  const { ops, takeOrder } = await world();
  freeze();
  await draftFor(await takeOrder());
  const res = await ops.agent.get('/v1/billing/invoices').query({ status: 'draft' });
  expect(res.status).toBe(200);
  expect(res.body.items[0].quotation).toEqual({ number: 'V/QO/2627/0001', date: '2026-10-15', validUntil: '2026-10-22' });
});

// --- Drafts left without a quotation (made by the release before quotations) ------------------------

const legacyDraft = async (takeOrder) => {
  const draft = await draftFor(await takeOrder());
  await Invoice.collection.updateOne({ _id: new mongoose.Types.ObjectId(draft.id) }, { $set: { quotation: null } });
  return draft;
};

test('a draft without a quotation gets a number on its first save, and keeps it', async () => {
  const { ops, takeOrder } = await world();
  freeze();
  const draft = await legacyDraft(takeOrder);
  const first = await put(ops, draft, { validUntil: '2026-10-30' });
  expect(first.status, JSON.stringify(first.body)).toBe(200);
  expect(first.body.invoice.quotation).toEqual({ number: 'V/QO/2627/0002', date: '2026-10-15', validUntil: '2026-10-30' });
  const again = await put(ops, first.body.invoice, {});
  expect(again.body.invoice.quotation.number).toBe('V/QO/2627/0002');
  expect(await counterValue()).toBe(2);
});

test('a draft without a quotation gets a number when its PDF is downloaded', async () => {
  const { ops, takeOrder } = await world();
  freeze();
  const draft = await legacyDraft(takeOrder);
  const r = await getPdf(ops, draft);
  expect(r.status).toBe(200);
  expect(r.headers['content-disposition']).toBe('attachment; filename="V-QO-2627-0002.pdf"');
  expect((await Invoice.findById(draft.id).lean()).quotation).toMatchObject({ number: 'V/QO/2627/0002', date: '2026-10-15', validUntil: '2026-10-22' });
});

test('two loads at once number a draft without a quotation once', async () => {
  const { takeOrder } = await world();
  freeze();
  const draft = await legacyDraft(takeOrder);
  const branchId = await branchIdOf();
  const [a, b, c] = await Promise.all([quotationSnapshot(branchId, draft.id), quotationSnapshot(branchId, draft.id), quotationSnapshot(branchId, draft.id)]);
  expect(new Set([a.number, b.number, c.number])).toEqual(new Set(['V/QO/2627/0002']));
  expect(await counterValue()).toBe(2);
});

test('a quotation can be found in the bills list by its number', async () => {
  const { ops, takeOrder } = await world();
  freeze();
  await draftFor(await takeOrder());
  await draftFor(await takeOrder());
  const find = async (q) => (await ops.agent.get('/v1/billing/invoices').query({ status: 'draft', q })).body.items.map((i) => i.quotation.number);
  expect(await find('V/QO/2627/0002')).toEqual(['V/QO/2627/0002']);
  expect(await find('0001')).toEqual(['V/QO/2627/0001']);
});
