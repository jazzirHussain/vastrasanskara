import { test, expect } from 'vitest';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import {
  pageBorder, header, detailsBand, parties, itemsTable, closing, frame,
} from '../src/modules/billing/pdfFrame.js';
import { renderPdf, FONT_FILES } from '../src/core/pdf/render.js';

const require = createRequire(import.meta.url);
const text = (node) => JSON.stringify(node);

// A 1x1 PNG, enough to exercise the logo and signature paths.
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

const fullSeller = {
  name: 'Sadashivanagar', legalName: 'VASTRA SANSKARA', gstin: '29BYBPR1438K1Z2', stateCode: '29', stateName: 'Karnataka',
  address: { line1: '#337, 18th Cross Road', line2: 'Sadashivanagar', city: 'Bengaluru', pincode: '560080' },
  phone: '7411135530', email: 'vastrasanskara@gmail.com', logoKey: null, pan: 'BYBPR1438K',
  bank: { accountName: 'Vastrasanskara', accountNumber: '015663400001413', ifsc: 'YESB0000156', bankName: 'Yes Bank, Malleswaram' },
  invoiceTerms: '1. Goods once sold will not be taken back or exchanged\n2. All disputes are subject to Karnataka jurisdiction only',
  signatureKey: null,
};
const customer = {
  id: 'c1', name: 'Harini Rao', gstin: '29ABCDE1234F1Z5', stateCode: '29', stateName: 'Karnataka',
  address: { line1: '12 Temple Road', line2: '', city: 'Mysuru', pincode: '570001' }, registered: true,
};
const full = {
  docType: 'invoice', title: 'Tax invoice', number: 'VS/2627/0001', date: '2026-10-15', seller: fullSeller, customer,
  placeOfSupply: { stateCode: '29', stateName: 'Karnataka', interState: false },
};

// The shape issueInvoice produced before M10: no pan, bank, invoiceTerms, signatureKey or quotation.
const oldSeller = {
  name: 'Main', legalName: 'Vastra', gstin: '29ABCDE1234F1Z5', stateCode: '29', stateName: 'Karnataka',
  address: { line1: '', line2: '', city: '', pincode: '' }, phone: null, email: null, logoKey: null,
};
const old = {
  docType: 'invoice', title: 'Tax invoice', number: 'VS/2526/0009', date: '2026-03-01', dueDate: '2026-03-01', seller: oldSeller,
  customer: { id: 'c2', name: 'Asha Rao', gstin: null, stateCode: '29', stateName: 'Karnataka', address: {}, registered: false },
  placeOfSupply: { stateCode: '29', stateName: 'Karnataka', interState: false }, reverseCharge: false, lines: [],
  totals: { total: 100000 }, amountInWords: 'Rupees One Thousand Only', notes: '', signatory: 'Vastra', order: null,
};

const rows = [
  { no: 1, name: 'Kurti & Trousers Set', detail: 'Ananda Blue / Mustard Yellow\nRani Pink / Baby Pink', qty: '7 PCS', rate: '2,500', total: '17,500' },
  { no: 2, name: 'Fabrics', detail: 'Bottom fabric 350*7.5 = 2625\nBeige bottom dye', qty: '1 PCS', rate: '5,195', total: '5,195' },
  { no: 3, name: 'Handworks', detail: '', qty: '1 PCS', rate: '4,500', total: '4,500' },
];

test('the page border is gold, inset and ornamented', () => {
  const node = pageBorder(1, { width: 595.28, height: 841.89 });
  const t = text(node);
  expect(t).toContain('#C9A44C');
  expect(node.canvas.length).toBeGreaterThan(4);
});

test('the header carries the seller in full', () => {
  const t = text(header(full, { logo: PNG, title: 'Quotation' }));
  for (const s of ['VASTRA SANSKARA', 'Pan No', 'BYBPR1438K', 'GSTIN', '29BYBPR1438K1Z2', '7411135530', 'vastrasanskara@gmail.com',
    '#337, 18th Cross Road', 'Bengaluru', '560080', 'QUOTATION', '#1F2A44', '#EEDFD3', 'NotoSerif']) {
    expect(t, s).toContain(s);
  }
  expect(t).toContain(PNG);
});

test('an old snapshot header has no PAN and an empty logo panel', () => {
  const t = text(header(old, { title: 'Tax invoice' }));
  expect(t).not.toContain('Pan No');
  expect(t).toContain('Vastra');
  expect(t).toContain('TAX INVOICE');
  expect(t).toContain('#EEDFD3');
});

test('the details band lays out label/value pairs', () => {
  const t = text(detailsBand([['Quotation No.', 'VS/QO/2627/0001'], ['Quotation Date', '15 Oct 2026'], ['HSN CODE', '998391']]));
  for (const s of ['Quotation No.', 'VS/QO/2627/0001', 'Quotation Date', 'HSN CODE', '998391', '#C9A44C']) expect(t, s).toContain(s);
});

test('parties show bill-to and ship-to', () => {
  const node = parties(full, {});
  const t = text(node);
  for (const s of ['Bill To', 'Ship To', 'Harini Rao', '12 Temple Road', '29ABCDE1234F1Z5', 'Place of Supply', 'Karnataka']) {
    expect(t, s).toContain(s);
  }
  expect(node.layout.vLineWidth(1)).toBeGreaterThan(0);
  expect(node.layout.vLineColor(1)).toBe('#C9A44C');
  expect(text(parties(old, { billLabel: 'Received from' }))).toContain('Received from');
});

test('the items table has the band header, details and a subtotal', () => {
  const t = text(itemsTable(rows, { subtotalQty: '9', subtotal: '₹27,195' }));
  for (const s of ['No', 'ITEMS/SERVICES', 'Qty.', 'Rate', 'Total', 'Kurti & Trousers Set', 'Rani Pink / Baby Pink', 'SUBTOTAL', '₹27,195', '#F6EFE2']) {
    expect(t, s).toContain(s);
  }
});

test('closing carries terms, bank, totals, words and signature', () => {
  const t = text(closing(full, {
    totalLabel: 'Total Amount', total: '₹27,195', words: 'Twenty Seven Thousand One Hundred Ninety Five Rupees',
    signature: PNG, extraTotals: [['Advance received', '-₹1,000']],
  }));
  for (const s of ['Terms & Conditions', 'Goods once sold', 'Bank Details', 'Vastrasanskara', 'YESB0000156', '015663400001413', 'Yes Bank, Malleswaram',
    'Advance received', 'Total Amount', '₹27,195', 'Total Amount (in words)', 'Twenty Seven Thousand', 'Signature', 'VASTRA SANSKARA']) {
    expect(t, s).toContain(s);
  }
  expect(t).toContain(PNG);
});

test('an old snapshot closing has no bank details or terms', () => {
  const t = text(closing(old, { totalLabel: 'Total Amount', total: '₹1,000', words: 'Rupees One Thousand Only' }));
  expect(t).not.toContain('Bank Details');
  expect(t).not.toContain('Terms & Conditions');
  expect(t).toContain('Signature');
  const blank = { ...full, seller: { ...fullSeller, bank: { accountName: '', accountNumber: '', ifsc: '', bankName: '' }, invoiceTerms: '' } };
  const b = text(closing(blank, { totalLabel: 'Total Amount', total: '₹1', words: 'One' }));
  expect(b).not.toContain('Bank Details');
  expect(b).not.toContain('Terms & Conditions');
});

const content = (snap, opts = {}) => [
  header(snap, { logo: opts.logo, title: 'Quotation' }),
  detailsBand([['Quotation No.', 'VS/QO/1'], ['Quotation Date', '15 Oct 2026']]),
  parties(snap, {}),
  itemsTable(rows, { subtotalQty: '9', subtotal: '₹27,195' }),
  closing(snap, { totalLabel: 'Total Amount', total: '₹27,195', words: 'Rupees', signature: opts.signature }),
];

test('the frame wraps content with the border background and navy text', () => {
  const def = frame(full, content(full));
  expect(typeof def.background).toBe('function');
  expect(def.defaultStyle.color).toBe('#1F2A44');
  expect(def.info.title).toContain('VS/2627/0001');
});

test('framed documents render as PDFs with and without images', async () => {
  for (const [snap, opts] of [[full, { logo: PNG, signature: PNG }], [full, {}], [old, {}]]) {
    const pdf = await renderPdf(frame(snap, content(snap, opts)));
    expect(pdf.subarray(0, 4).toString()).toBe('%PDF');
  }
});

test('the bundled serif font is a real TTF covered by the OFL', () => {
  const fontkit = require('fontkit');
  const font = fontkit.openSync(FONT_FILES.serif);
  expect(font.familyName).toBe('Noto Serif');
  expect(font.hasGlyphForCodePoint(0x56)).toBe(true);
  expect(readFileSync(FONT_FILES.serif).subarray(0, 4).toString('hex')).toBe('00010000');
  expect(readFileSync(new URL('../assets/fonts/README.txt', import.meta.url), 'utf8')).toContain('NotoSerif-Bold.ttf');
});
