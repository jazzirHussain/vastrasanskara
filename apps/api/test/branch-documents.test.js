import { test, expect } from 'vitest';
import { useTestDb } from './helpers/db.js';
import { buildTestApp, loginAs } from './helpers/app.js';
import { sellerSnapshot } from '../src/modules/billing/documents.js';
import { getBranch } from '../src/modules/branches/service.js';
useTestDb();
const app = buildTestApp();

const prefixes = { invoice: 'INV', creditNote: 'CN', receiptVoucher: 'RV', receipt: 'RCPT', refund: 'RF', expense: 'EXP', order: 'VS/ORD', quotation: 'V/QO' };
const bank = { accountName: 'Vastrasanskara', accountNumber: '015663400001413', ifsc: 'YESB0000156', bankName: 'Yes Bank, Malleswaram' };

test('PAN, bank, terms and prefix round-trip through PUT and GET', async () => {
  const { agent } = await loginAs(app, { roles: ['admin'] });
  const body = { pan: 'BYBPR1438K', bank, invoiceTerms: '1. x', signatureKey: null, prefixes };
  expect((await agent.put('/v1/branch').send(body)).status).toBe(200);
  expect((await agent.get('/v1/branch')).body).toMatchObject(body);
});

test('a signature must be this branch\'s upload', async () => {
  const { agent, user } = await loginAs(app, { roles: ['admin'] });
  const foreign = '000000000000000000000000/branch_signature/2026/7c9e6679-7425-40de-944b-e07fc1f90ae7.png';
  const r = await agent.put('/v1/branch').send({ signatureKey: foreign });
  expect(r.status).toBe(400);
  expect(JSON.stringify(r.body)).toContain('signatureKey');
  const own = `${user.branchId}/branch_signature/2026/7c9e6679-7425-40de-944b-e07fc1f90ae7.png`;
  expect((await agent.put('/v1/branch').send({ signatureKey: own })).status).toBe(200);
});

test('sellerSnapshot carries PAN, bank, terms and signature, with defaults', async () => {
  const { agent, user } = await loginAs(app, { roles: ['admin'] });
  await agent.put('/v1/branch').send({ pan: 'BYBPR1438K', bank, invoiceTerms: 'T' });
  const snap = sellerSnapshot(await getBranch(user.branchId));
  expect(snap).toMatchObject({ pan: 'BYBPR1438K', bank, invoiceTerms: 'T', signatureKey: null });
});

test('new branch fields default sensibly', async () => {
  const { agent } = await loginAs(app, { roles: ['admin'] });
  await agent.put('/v1/branch').send({ name: 'Vastrasanskara' });
  const b = (await agent.get('/v1/branch')).body;
  expect(b.prefixes.quotation).toBe('V/QO');
  expect(b.invoiceTerms).toContain('Goods once sold');
});

test('the signature can be read only by those who edit settings or see money', async () => {
  const { agent } = await loginAs(app, { roles: ['admin'] });
  const { body } = await agent.post('/v1/files/upload-url').send({ purpose: 'branch_signature', contentType: 'image/png', size: 3 });
  const { agent: designer } = await loginAs(app, { roles: ['designer'] });
  const { agent: ops } = await loginAs(app, { roles: ['operations'] });
  expect((await designer.get('/v1/files/url').query({ key: body.key })).status).toBe(404);
  expect((await ops.get('/v1/files/url').query({ key: body.key })).status).toBe(200);
  expect((await agent.get('/v1/files/url').query({ key: body.key })).status).toBe(200);
});
