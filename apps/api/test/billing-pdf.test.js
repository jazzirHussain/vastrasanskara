import { test, expect, vi, afterEach } from 'vitest';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { useTestDb } from './helpers/db.js';
import { buildTestApp } from './helpers/app.js';
import { billingHelpers } from './helpers/billing.js';
import { clock } from '../src/clock.js';
import { Branch } from '../src/modules/branches/model.js';
import { Customer } from '../src/modules/customers/model.js';
import { BillingDocument } from '../src/modules/billing/model.js';
import { renderPendingPdfs } from '../src/modules/billing/service.js';
import { documentDefinition } from '../src/modules/billing/pdfLayouts.js';
import { FONT_FILES, renderPdf } from '../src/core/pdf/render.js';
import * as customers from '../src/modules/customers/service.js';
import * as layouts from '../src/modules/billing/pdfLayouts.js';
import { taxBlock } from '../src/modules/billing/pdfLayouts.js';

useTestDb();
const app = buildTestApp();
const storage = app.locals.storage;
const { world, draftFor, issue, pay } = billingHelpers(app);
const require = createRequire(import.meta.url);

afterEach(() => vi.restoreAllMocks());

const ok = (r, status = 201) => expect(r.status, JSON.stringify(r.body)).toBe(status);
const text = (def) => JSON.stringify(def);
const issued = async (ops, order) => {
  const r = await issue(ops, await draftFor(order));
  ok(r);
  return r.body.invoice;
};

test("an issued bill's PDF is rendered from its snapshot and its hash stored", async () => {
  const { ops, takeOrder } = await world();
  const bill = await issued(ops, await takeOrder());
  const result = await renderPendingPdfs({ storage });
  expect(result).toEqual({ rendered: 1, failed: 0 });
  const doc = await BillingDocument.findById(bill.id).lean();
  expect(doc.pdf).toMatchObject({ status: 'ready', size: expect.any(Number), lastError: null });
  const head = await storage.headObject(doc.pdf.key);
  expect(head.sha256).toBe(doc.pdf.sha256);
  expect(head.contentType).toBe('application/pdf');
  const chunks = [];
  for await (const c of await storage.getObject(doc.pdf.key)) chunks.push(c);
  expect(Buffer.concat(chunks).subarray(0, 4).toString()).toBe('%PDF');
  expect(doc.status).toBe('issued');
});

test('the PDF uses only the snapshot', async () => {
  const { ops, takeOrder, customerId } = await world();
  const bill = await issued(ops, await takeOrder());
  const doc = await BillingDocument.findById(bill.id).lean();
  await Customer.updateOne({ _id: customerId }, { name: 'Asha Menon' });
  const spy = vi.spyOn(customers, 'getCustomer');
  expect(text(documentDefinition(doc.snapshot))).toContain('Asha Rao');
  expect(text(documentDefinition(doc.snapshot))).not.toContain('Asha Menon');
  await renderPendingPdfs({ storage });
  expect(spy).not.toHaveBeenCalled();
});

test('the bill layout carries the GST fields', async () => {
  const { ops, takeOrder, customerId } = await world();
  const order = await takeOrder({ prices: [450000] });
  await pay(ops, { customerId, orderId: order.id, amount: 100000, mode: 'cash' });
  const bill = await issued(ops, order);
  const snap = (await BillingDocument.findById(bill.id).lean()).snapshot;
  const t = text(documentDefinition(snap));
  for (const s of ['TAX INVOICE', 'Original for recipient', '29ABCDE1234F1Z5', 'Karnataka', 'HSN', '6206', 'CGST 6%', 'SGST 6%',
    'Total Amount (in words)', 'Rupees', 'Signature', 'Reverse charge: No', 'Advance received', 'Balance due', 'Invoice No.', 'Invoice Date', 'Due Date']) {
    expect(t, s).toContain(s);
  }
  expect(t).not.toContain('IGST');
  const inter = { ...snap, placeOfSupply: { ...snap.placeOfSupply, interState: true, stateCode: '27', stateName: 'Maharashtra' } };
  expect(text(documentDefinition(inter))).toContain('IGST');
  expect(text(documentDefinition({ ...snap, advanceApplied: 0 }))).not.toContain('Balance due');
});

test('credit notes, receipts, vouchers and refunds render', async () => {
  const { ops, admin, customerId, takeOrder } = await world();
  const order = await takeOrder({ prices: [450000] });
  ok(await pay(ops, { customerId, orderId: order.id, amount: 100000, mode: 'cash' }));
  const bill = await issued(ops, order);
  ok(await admin.agent.post(`/v1/billing/invoices/${bill.id}/credit-notes`).set('Idempotency-Key', 'cn1').send({ reason: 'Price reduced', full: true, lines: [] }));
  const order2 = await takeOrder({ prices: [200000] });
  ok(await pay(ops, { customerId, orderId: order2.id, amount: 50000, mode: 'upi' }));
  ok(await admin.agent.post('/v1/billing/refunds').set('Idempotency-Key', 'rf1').send({ customerId, orderId: order2.id, amount: 50000, mode: 'cash', reason: 'Order cancelled' }));
  const docs = await BillingDocument.find().lean();
  const types = docs.map((d) => d.type);
  expect(types).toEqual(expect.arrayContaining(['credit_note', 'invoice', 'receipt', 'refund']));
  const result = await renderPendingPdfs({ storage, limit: 50 });
  expect(result).toEqual({ rendered: docs.length, failed: 0 });
  expect(await BillingDocument.countDocuments({ 'pdf.status': 'ready' })).toBe(docs.length);
  const note = (await BillingDocument.findOne({ type: 'credit_note' }).lean()).snapshot;
  expect(text(documentDefinition(note))).toContain(bill.number);
});

test('a failed render is retried later and the bill stays issued', async () => {
  const { ops, takeOrder } = await world();
  const bill = await issued(ops, await takeOrder());
  const now = new Date(clock.now());
  vi.spyOn(storage, 'putObject').mockRejectedValueOnce(new Error('disk full'));
  expect(await renderPendingPdfs({ storage, now })).toEqual({ rendered: 0, failed: 1 });
  let doc = await BillingDocument.findById(bill.id).lean();
  expect(doc.status).toBe('issued');
  expect(doc.pdf).toMatchObject({ status: 'pending', attempts: 1, lastError: 'disk full' });
  expect(doc.pdf.nextAttemptAt.getTime()).toBe(now.getTime() + 60_000);
  expect(await renderPendingPdfs({ storage, now })).toEqual({ rendered: 0, failed: 0 });
  const later = new Date(now.getTime() + 61_000);
  expect(await renderPendingPdfs({ storage, now: later })).toEqual({ rendered: 1, failed: 0 });
  doc = await BillingDocument.findById(bill.id).lean();
  expect(doc.pdf.status).toBe('ready');
});

test('two runs at once render each document once', async () => {
  const { ops, takeOrder } = await world();
  await issued(ops, await takeOrder());
  await issued(ops, await takeOrder());
  const put = vi.spyOn(storage, 'putObject');
  const [a, b] = await Promise.all([renderPendingPdfs({ storage }), renderPendingPdfs({ storage })]);
  expect(a.rendered + b.rendered).toBe(2);
  expect(put).toHaveBeenCalledTimes(2);
});

test('the PDF link needs money.view', async () => {
  const { ops, d1, takeOrder } = await world();
  const bill = await issued(ops, await takeOrder());
  expect((await d1.agent.get(`/v1/billing/documents/${bill.id}/pdf`)).status).toBe(403);
  const before = await ops.agent.get(`/v1/billing/documents/${bill.id}/pdf`);
  ok(before, 200);
  expect(before.body).toMatchObject({ status: 'pending', url: null, filename: expect.stringMatching(/^[^/]+\.pdf$/) });
  await renderPendingPdfs({ storage });
  const after = await ops.agent.get(`/v1/billing/documents/${bill.id}/pdf`);
  expect(after.body.status).toBe('ready');
  expect(after.body.url).toMatch(/^http/);
  const key = (await BillingDocument.findById(bill.id).lean()).pdf.key;
  expect((await d1.agent.get('/v1/files/url').query({ key })).status).toBe(404);
  expect((await ops.agent.get('/v1/files/url').query({ key })).status).toBe(200);
});

test('the bundled font has the rupee sign', () => {
  const fontkit = require('fontkit');
  for (const file of Object.values(FONT_FILES)) {
    expect(fontkit.openSync(file).hasGlyphForCodePoint(0x20b9), file).toBe(true);
  }
  expect(readFileSync(new URL('../assets/fonts/OFL.txt', import.meta.url), 'utf8')).toContain('SIL Open Font License');
});

test('a receipt voucher lays out and renders as a PDF', async () => {
  const seller = { legalName: 'Vastra', gstin: '29ABCDE1234F1Z5', stateCode: '29', stateName: 'Karnataka', address: {}, phone: '080 1234', email: 'a@b.in' };
  const snapshot = {
    docType: 'receipt_voucher', title: 'Receipt voucher', number: 'RV/2627/0001', date: '2026-10-30', seller,
    customer: { name: 'Asha Rao', address: {}, stateName: 'Karnataka' },
    placeOfSupply: { stateCode: '29', stateName: 'Karnataka', interState: false },
    lines: [{ hsnSac: '998821', rateBp: 500, gross: 105000, taxable: 100000, cgst: 2500, sgst: 2500, igst: 0 }],
    totals: { gross: 105000, taxable: 100000, cgst: 2500, sgst: 2500, igst: 0, roundOff: 0 },
    amountInWords: 'Rupees One Thousand Fifty Only', against: { orderNo: 'ORD-1' }, receiptNo: 'RC/2627/0001',
  };
  const def = documentDefinition(snapshot);
  expect(text(def)).toContain('RV/2627/0001');
  expect((await renderPdf(def)).subarray(0, 4).toString()).toBe('%PDF');
});

test('a logo that cannot be embedded does not block the bill', async () => {
  const { ops, takeOrder } = await world();
  const logoKey = `${(await Branch.findOne())._id}/branch_logo/2026/00000000-0000-0000-0000-000000000000.webp`;
  await storage.putObject({ key: logoKey, body: Buffer.from('RIFF....WEBPVP8 '), contentType: 'image/webp' });
  await Branch.updateOne({}, { logoKey });
  const bill = await issued(ops, await takeOrder());
  expect(await renderPendingPdfs({ storage })).toEqual({ rendered: 1, failed: 0 });
  expect((await BillingDocument.findById(bill.id).lean()).pdf.status).toBe('ready');
});

test('the printed bill shows readable dates, the shop contact and each line once', async () => {
  const { ops, takeOrder } = await world();
  await Branch.updateOne({}, { phone: '080 2345 6789', email: 'shop@vastra.test', address: { line1: '12 Temple Road', city: 'Mysuru', pincode: '570001' } });
  const bill = await issued(ops, await takeOrder());
  const snap = (await BillingDocument.findById(bill.id).lean()).snapshot;
  const t = text(documentDefinition(snap));
  for (const s of ['080 2345 6789', 'shop@vastra.test', '12 Temple Road', 'Mysuru, Karnataka, 570001']) expect(t, s).toContain(s);
  expect(t).toMatch(/"\d{1,2} [A-Z][a-z]{2} \d{4}"/);
  expect(t).not.toMatch(/\d{4}-\d{2}-\d{2}/);
  const lines = documentDefinition({ ...snap, lines: [{ ...snap.lines[0], description: 'Blouse — Blouse (VS/ORD/1)' }] });
  expect(text(lines)).toContain('Blouse (VS/ORD/1)');
  expect(text(lines)).not.toContain('Blouse — Blouse');
});

// --- M10: the new design ---------------------------------------------------------------------------

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const oldSeller = { legalName: 'Vastra', gstin: '29ABCDE1234F1Z5', stateCode: '29', stateName: 'Karnataka', address: {}, phone: '080 1234', email: 'a@b.in' };
const oldBase = {
  seller: oldSeller, customer: { name: 'Asha Rao', address: {}, stateName: 'Karnataka' },
  placeOfSupply: { stateCode: '29', stateName: 'Karnataka', interState: false }, amountInWords: 'Rupees One Thousand Only',
};
const oldLine = { description: 'Blouse', quantity: 1, rate: 100000, discount: 0, taxable: 100000, gstRateBp: 500, cgst: 2500, sgst: 2500, igst: 0, total: 105000, item: { hsnSac: '6206', unit: 'pcs' } };
const oldTotals = { gross: 105000, taxable: 100000, cgst: 2500, sgst: 2500, igst: 0, roundOff: 0, total: 105000 };
const OLD = {
  invoice: { ...oldBase, docType: 'invoice', title: 'Tax invoice', number: 'VS/1', date: '2026-03-01', dueDate: '2026-03-08', reverseCharge: false,
    lines: [oldLine], totals: oldTotals, taxSummary: [{ hsnSac: '6206', rateBp: 500, taxable: 100000, cgst: 2500, sgst: 2500, igst: 0 }], advanceApplied: 20000, balanceDue: 85000 },
  credit_note: { ...oldBase, docType: 'credit_note', title: 'Credit note', number: 'CN/1', date: '2026-03-02', reason: 'Price reduced', original: { number: 'VS/1', date: '2026-03-01' },
    lines: [{ hsnSac: '6206', description: 'Blouse', taxable: 100000, gstRateBp: 500, cgst: 2500, sgst: 2500, igst: 0, total: 105000 }], totals: oldTotals },
  receipt_voucher: { ...oldBase, docType: 'receipt_voucher', title: 'Receipt voucher', number: 'RV/1', date: '2026-03-01', against: { orderNo: 'ORD-1' }, receiptNo: 'RC/1',
    lines: [{ hsnSac: '998821', rateBp: 500, gross: 105000, taxable: 100000, cgst: 2500, sgst: 2500, igst: 0 }], totals: oldTotals },
  receipt: { ...oldBase, docType: 'receipt', title: 'Receipt', number: 'RC/1', date: '2026-03-01', mode: 'upi', reference: 'UTR1', amount: 105000, against: { orderNo: 'ORD-1' } },
  refund: { ...oldBase, docType: 'refund', title: 'Refund voucher', number: 'RF/1', date: '2026-03-01', mode: 'cash', reason: 'Cancelled', amount: 50000, against: { orderNo: 'ORD-1' },
    rvReversal: { cgst: 100, sgst: 100, igst: 0 } },
};

test.each(Object.keys(OLD))('an old-shape %s snapshot still renders in the new frame', async (type) => {
  const def = documentDefinition(OLD[type]);
  expect(def.background).toBeTypeOf('function');
  expect((await renderPdf(def)).subarray(0, 4).toString()).toBe('%PDF');
  expect((await renderPdf(documentDefinition(OLD[type], { logo: PNG, signature: PNG }))).subarray(0, 4).toString()).toBe('%PDF');
});

test('the invoice shows the quotation number only when it has one, and the bank details when the seller has them', () => {
  const inv = OLD.invoice;
  expect(text(documentDefinition(inv))).not.toContain('Quotation No.');
  expect(text(documentDefinition(inv))).not.toContain('Bank Details');
  const withQ = documentDefinition({ ...inv, quotation: { number: 'VS/QO/2627/0007', date: '2026-02-20' } });
  expect(text(withQ)).toContain('Quotation No.');
  expect(text(withQ)).toContain('VS/QO/2627/0007');
  const withBank = documentDefinition({ ...inv, seller: { ...oldSeller, pan: 'BYBPR1438K', bank: { accountName: 'Vastra', accountNumber: '123', ifsc: 'YESB0000156', bankName: 'Yes' } } });
  expect(text(withBank)).toContain('Bank Details');
  expect(text(withBank)).toContain('Pan No');
});

test('each type carries its own title and references', () => {
  const t = (type) => text(documentDefinition(OLD[type]));
  expect(t('credit_note')).toContain('CREDIT NOTE');
  expect(t('credit_note')).toContain('Against Bill');
  expect(t('credit_note')).toContain('VS/1');
  expect(t('credit_note')).toContain('Price reduced');
  expect(t('receipt_voucher')).toContain('RECEIPT VOUCHER');
  expect(t('receipt_voucher')).toContain('Advance Received');
  expect(t('receipt_voucher')).toContain('RC/1');
  expect(t('receipt')).toContain('"RECEIPT"');
  expect(t('receipt')).toContain('Received From');
  expect(t('receipt')).not.toContain('Ship To');
  expect(t('refund')).toContain('REFUND VOUCHER');
  expect(t('refund')).toContain('Paid To');
  expect(t('refund')).not.toContain('Ship To');
  expect(t('invoice')).toContain('Ship To');
});

test('taxBlock lists HSN, taxable value and the tax heads, IGST between states', () => {
  const rows = [{ hsnSac: '6206', rateBp: 500, taxable: 100000, cgst: 2500, sgst: 2500, igst: 0 }];
  const t = text(taxBlock({ placeOfSupply: { interState: false }, taxSummary: rows }));
  for (const s of ['HSN', '6206', 'CGST 2.5%', 'SGST 2.5%']) expect(t, s).toContain(s);
  const inter = text(taxBlock({ placeOfSupply: { interState: true }, taxSummary: [{ ...rows[0], cgst: 0, sgst: 0, igst: 5000, rateBp: 500 }] }));
  expect(inter).toContain('IGST 5%');
  expect(inter).not.toContain('CGST');
});

test('renderPendingPdfs passes the seller signature to the layout', async () => {
  const { ops, takeOrder } = await world();
  const branch = await Branch.findOne();
  const signatureKey = `${branch._id}/branch_signature/2026/00000000-0000-0000-0000-000000000001.png`;
  await storage.putObject({ key: signatureKey, body: Buffer.from(PNG.split(',')[1], 'base64'), contentType: 'image/png' });
  await Branch.updateOne({}, { signatureKey });
  await issued(ops, await takeOrder());
  const spy = vi.spyOn(layouts, 'documentDefinition');
  expect(await renderPendingPdfs({ storage })).toEqual({ rendered: 1, failed: 0 });
  expect(spy.mock.calls[0][1].signature).toBe(PNG);
});

test('a typical bill with a discount, a round off, a quotation, an advance, terms, bank, logo and signature fits one A4 page', async () => {
  const seller = { ...oldSeller, pan: 'BYBPR1438K', address: { line1: '#337, 18th Cross Road', city: 'Bengaluru', pincode: '560080' },
    bank: { accountName: 'Vastrasanskara', accountNumber: '015663400001413', ifsc: 'YESB0000156', bankName: 'Yes Bank, Malleswaram, Bangalore' },
    invoiceTerms: '1. Goods once sold will not be taken back or exchanged\n2. All disputes are subject to Karnataka jurisdiction only' };
  const line = (d, q, r) => ({ ...oldLine, description: d, quantity: q, rate: r, taxable: q * r, invoiceDiscountShare: 0, cgst: q * r * 0.025, sgst: q * r * 0.025, total: q * r * 1.05 });
  const lines = [line('Kurti Set\nAnanda Blue / Mustard Yellow\nRani Pink / Baby Pink', 7, 250000), line('Fabrics\nBottom 350*7.5 = 2625\nBeige dye', 1, 520000), { ...line('Handworks\nRustic Peach -2000', 1, 450000), discount: 50000, discountReason: 'Festival' }];
  const totals = { ...oldTotals, cgst: 66250, sgst: 66250, roundOff: 32 };
  const customer = { name: 'Harini Sadashiv nagar', stateName: 'Karnataka', gstin: '29ABCDE1234F1Z5', address: { line1: '12 Temple Road', city: 'Bengaluru', pincode: '560080' } };
  const snap = { ...OLD.invoice, seller, customer, lines, totals, invoiceDiscount: { amount: 10000, reason: 'Loyal' }, advanceApplied: 200000, balanceDue: 1000000, notes: '',
    quotation: { number: 'VS/QO/2627/0086', date: '2026-02-20' } };
  const pdf = await renderPdf(documentDefinition(snap, { logo: PNG, signature: PNG }));
  const pages = (pdf.toString('latin1').match(/\/Type\s*\/Page(?![s\w])/g) ?? []).length;
  expect(pages).toBe(1);
});

test('a line discount is printed under the item, with its reason', () => {
  const snap = { ...OLD.invoice, lines: [{ ...oldLine, rate: 500000, taxable: 450000, discount: 50000, discountReason: 'Festival' }] };
  const t = text(documentDefinition(snap));
  expect(t).toContain('Discount -₹500.00');
  expect(t).toContain('Festival');
  expect(text(documentDefinition(OLD.invoice))).not.toContain('Discount -');
});

// --- The printed totals column adds up -----------------------------------------------------------

const paiseOf = (s) => Math.round(Number(String(s).replace(/[₹,]/g, '')) * 100);
const nodes = (n, out = []) => {
  if (Array.isArray(n)) n.forEach((x) => nodes(x, out));
  else if (n && typeof n === 'object') { out.push(n); Object.values(n).forEach((x) => nodes(x, out)); }
  return out;
};
// The printed SUBTOTAL, each row of the totals column and the bold total, read back from the definition.
function printedTotals(def) {
  const tables = nodes(def.content).filter((n) => n.table?.body);
  const foot = tables.map((t) => t.table.body.at(-1)).find((row) => row.some((c) => c?.text === 'SUBTOTAL'));
  const closing = nodes(def.content).find((n) => n.columns?.[1]?.stack?.some((x) => x.text === 'Total Amount (in words)'));
  const right = closing.columns[1].stack.filter((x) => x.table);
  const extras = right.length > 1 ? right[0].table.body.map(([k, v]) => [k.text, v.text]) : [];
  const [label, total] = right.at(-1).table.body[0].map((c) => c.text);
  return { subtotal: foot.at(-1).text, extras, label, total };
}
// subtotal - discount + taxes + round off = total; a 'Total' row mid-column must equal the sum so far.
function expectReconciles(def) {
  const { subtotal, extras, label, total } = printedTotals(def);
  let running = paiseOf(subtotal);
  for (const [k, v] of extras) {
    if (k === 'Total') expect(paiseOf(v), `Total row after ${running}`).toBe(running);
    else running += paiseOf(v);
  }
  expect(paiseOf(total), `${label}: ${JSON.stringify({ subtotal, extras })}`).toBe(running);
}

// Two lines, a bill discount shared across them, 5% GST and a round off; every figure consistent.
const reconLines = [
  { ...oldLine, description: 'Blouse', quantity: 1, rate: 100000, taxable: 95000, invoiceDiscountShare: 5000, cgst: 2375, sgst: 2375, igst: 0, total: 99750 },
  { ...oldLine, description: 'Lining', quantity: 1, rate: 50020, taxable: 47520, invoiceDiscountShare: 2500, cgst: 1188, sgst: 1188, igst: 0, total: 49896 },
];
const reconTotals = { gross: 149646, taxable: 142520, cgst: 3563, sgst: 3563, igst: 0, roundOff: -46, total: 149600 };
const reconInvoice = { ...OLD.invoice, lines: reconLines, totals: reconTotals, invoiceDiscount: { amount: 7500 }, taxSummary: undefined, advanceApplied: 0, balanceDue: 149600 };

test('the invoice totals column adds up: subtotal, bill discount, CGST, SGST and round off make the total', () => {
  const def = documentDefinition(reconInvoice);
  expectReconciles(def);
  const labels = printedTotals(def).extras.map(([k]) => k);
  expect(labels).toEqual(['Bill discount', 'CGST', 'SGST', 'Round off']);
});

test('with an advance the column reaches the total before the advance is taken off', () => {
  expectReconciles(documentDefinition({ ...reconInvoice, advanceApplied: 20000, balanceDue: 129600 }));
});

test('between states the invoice adds IGST instead of CGST and SGST', () => {
  const lines = reconLines.map((l) => ({ ...l, cgst: 0, sgst: 0, igst: l.cgst + l.sgst }));
  const def = documentDefinition({ ...reconInvoice, lines, placeOfSupply: { ...reconInvoice.placeOfSupply, interState: true }, totals: { ...reconTotals, cgst: 0, sgst: 0, igst: 7126 } });
  expectReconciles(def);
  expect(printedTotals(def).extras.map(([k]) => k)).toEqual(['Bill discount', 'IGST', 'Round off']);
});

test('the credit note totals column adds up', () => {
  const lines = [{ hsnSac: '6206', description: 'Blouse', taxable: 47520, gstRateBp: 500, cgst: 1188, sgst: 1188, igst: 0, total: 49896 }];
  expectReconciles(documentDefinition({ ...OLD.credit_note, lines, totals: { gross: 49896, taxable: 47520, cgst: 1188, sgst: 1188, igst: 0, roundOff: 4, total: 49900 } }));
});

test('the quotation totals column adds up through its one GST line', () => {
  const def = documentDefinition({ ...reconInvoice, docType: 'quotation', title: 'Quotation', number: 'V/QO/2627/0001', validUntil: '2026-03-08' });
  expectReconciles(def);
  expect(printedTotals(def).extras.map(([k]) => k)).toEqual(['Bill discount', 'GST', 'Round off']);
});
