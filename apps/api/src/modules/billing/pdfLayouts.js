import { displayDate } from '@vs/shared/fy.js';
import { formatINR } from '@vs/shared/money.js';
import { frame, header, detailsBand, parties, itemsTable, closing, GOLD } from './pdfFrame.js';

// Pure: a stored snapshot in, a pdfmake document definition out. Nothing here reads the database,
// so a document prints as it was issued, whatever has changed since. The look lives in pdfFrame.js;
// this file decides what each document type puts in it.

// "Blouse — Blouse (GN)" reads better as "Blouse (GN)".
const tidy = (text) => String(text ?? '').replace(/^(.+?) — \1(?= \(|$)/, '$1');
const inr = (paise) => formatINR(paise ?? 0);
const pct = (bp) => `${(bp ?? 0) / 100}%`;
const GREY = '#555555';
const MODES = { cash: 'Cash', upi: 'UPI', card: 'Card', bank_transfer: 'Bank transfer', cheque: 'Cheque' };
const modeName = (mode) => MODES[mode] ?? String(mode ?? '').replace(/_/g, ' ');
const date = (d) => (d ? displayDate(d) : '');
const interState = (snapshot) => Boolean(snapshot.placeOfSupply?.interState);

// --- Tax block ---------------------------------------------------------------------------------

// One entry per HSN and rate: the issued taxSummary, or the lines grouped when a snapshot has none.
function taxRowsOf(snapshot) {
  if (snapshot.taxSummary?.length) return snapshot.taxSummary;
  const groups = new Map();
  for (const l of snapshot.lines ?? []) {
    const hsnSac = l.item?.hsnSac ?? l.hsnSac ?? '';
    const rateBp = l.rateBp ?? l.gstRateBp ?? 0;
    const key = `${hsnSac}|${rateBp}`;
    const g = groups.get(key) ?? { hsnSac, rateBp, taxable: 0, cgst: 0, sgst: 0, igst: 0 };
    for (const head of ['taxable', 'cgst', 'sgst', 'igst']) g[head] += l[head] ?? 0;
    groups.set(key, g);
  }
  return [...groups.values()];
}

/** HSN, taxable value and the tax heads (CGST x% and SGST x%, or IGST x%) for each rate on the document. */
export function taxBlock(snapshot) {
  const rows = taxRowsOf(snapshot);
  if (!rows.length) return { text: '' };
  const inter = interState(snapshot);
  const cell = (text, extra = {}) => ({ text, fontSize: 8.5, ...extra });
  const head = (text, extra = {}) => cell(text, { bold: true, ...extra });
  const taxCell = (r) => ({
    stack: (inter ? [['IGST', r.igst]] : [['CGST', r.cgst], ['SGST', r.sgst]]).map(([name, amount]) => ({
      columns: [cell(`${name} ${pct(inter ? r.rateBp : r.rateBp / 2)}`, { color: GREY }), cell(inr(amount), { alignment: 'right', width: 52 })],
    })),
  });
  return {
    table: {
      headerRows: 1,
      dontBreakRows: true,
      widths: [42, 58, '*'],
      body: [
        [head('HSN/SAC'), head('Taxable', { alignment: 'right' }), head('Tax', { alignment: 'right' })],
        ...rows.map((r) => [cell(String(r.hsnSac ?? '')), cell(inr(r.taxable), { alignment: 'right' }), taxCell(r)]),
      ],
    },
    layout: {
      hLineWidth: (i) => (i === 1 ? 0.5 : 0),
      vLineWidth: () => 0,
      hLineColor: () => GOLD,
      paddingLeft: () => 4,
      paddingRight: () => 4,
      paddingTop: () => 3,
      paddingBottom: () => 3,
    },
    margin: [0, 0, 0, 12],
  };
}

// --- Shared pieces -----------------------------------------------------------------------------

const small = (text) => ({ text, fontSize: 8.5, color: GREY, margin: [0, 4, 0, 0] });

const qtyOf = (l) => `${l.quantity}${l.item?.unit ? ` ${String(l.item.unit).toUpperCase()}` : ''}`;
const sum = (list, f) => list.reduce((s, x) => s + f(x), 0);

// The first line of a description is the item's name; any further lines are its detail.
function splitDescription(description) {
  const [name, ...rest] = String(description ?? '').split('\n');
  return { name: tidy(name), detail: rest.join('\n').trim() };
}

// A line discount is shown under the item so rate x qty and the printed total reconcile.
function withDiscount({ name, detail }, l) {
  if (!l.discount) return { name, detail };
  const note = `Discount -${inr(l.discount)}${l.discountReason ? ` (${l.discountReason})` : ''}`;
  return { name, detail: detail ? `${detail}
${note}` : note };
}

const roundOffRow = (t) => (t?.roundOff ? [['Round off', inr(t.roundOff)]] : []);

// The document's tax heads in the totals column, so subtotal, discount, tax and round off add up to the total.
const taxTotalRows = (snapshot, t) => {
  const heads = interState(snapshot) ? [['IGST', t?.igst]] : [['CGST', t?.cgst], ['SGST', t?.sgst]];
  return heads.some(([, amount]) => amount) ? heads.map(([name, amount]) => [name, inr(amount)]) : [];
};

function document(snapshot, { logo, signature, title, band, before = [], middle = [], total, aside = [] }) {
  return frame(snapshot, [
    header(snapshot, { logo, title }),
    detailsBand(band),
    ...before,
    ...middle,
    closing(snapshot, { signature, words: snapshot.amountInWords, aside, ...total }),
  ]);
}

// --- Documents ---------------------------------------------------------------------------------

function invoiceDefinition(snapshot, { logo, signature }) {
  const t = snapshot.totals ?? {};
  const lines = snapshot.lines ?? [];
  // The line's total here is before tax and after its own and its share of the bill discount, so the
  // bill discount is added back for the subtotal and shown as its own deduction below.
  const lineTotal = (l) => (l.taxable ?? 0) + (l.invoiceDiscountShare ?? 0);
  const rows = lines.map((l, i) => ({
    no: i + 1,
    ...withDiscount(splitDescription(l.description), l),
    qty: qtyOf(l),
    rate: inr(l.rate),
    total: inr(lineTotal(l)),
  }));
  const advance = snapshot.advanceApplied ?? 0;
  const extraTotals = [
    ...(snapshot.invoiceDiscount?.amount ? [['Bill discount', `-${inr(snapshot.invoiceDiscount.amount)}`]] : []),
    ...taxTotalRows(snapshot, t),
    ...roundOffRow(t),
    ...(advance > 0
      ? [['Total', inr(t.total)], ['Advance received', `-${inr(advance)}`]]
      : []),
  ];
  const band = [
    ['Invoice No.', snapshot.number],
    ['Invoice Date', date(snapshot.date)],
    ['Due Date', date(snapshot.dueDate)],
    ...(snapshot.quotation?.number ? [['Quotation No.', snapshot.quotation.number]] : []),
  ];
  return document(snapshot, {
    logo,
    signature,
    title: 'TAX INVOICE',
    band,
    before: [
      small(`Original for recipient   ·   Reverse charge: ${snapshot.reverseCharge ? 'Yes' : 'No'}`),
      parties(snapshot),
      ...(snapshot.order ? [{ text: `Order: ${snapshot.order.orderNo}`, fontSize: 9, color: GREY, margin: [0, 0, 0, 6] }] : []),
    ],
    middle: [
      itemsTable(rows, { subtotalQty: String(sum(lines, (l) => Number(l.quantity) || 0)), subtotal: inr(sum(lines, lineTotal)) }),
      ...(snapshot.notes ? [{ text: [{ text: 'Notes  ', bold: true }, snapshot.notes], fontSize: 9, margin: [0, 8, 0, 0] }] : []),
    ],
    aside: [taxBlock(snapshot)],
    total: advance > 0
      ? { totalLabel: 'Balance due', total: inr(snapshot.balanceDue ?? t.total - advance), extraTotals }
      : { totalLabel: 'Total Amount', total: inr(t.total), extraTotals },
  });
}

// HSN CODE is shown only when every line is under one.
const sharedHsn = (lines) => {
  const codes = new Set(lines.map((l) => l.item?.hsnSac ?? l.hsnSac ?? ''));
  return codes.size === 1 ? [...codes][0] : '';
};

// A quotation is read by customers, who expect dd/mm/yyyy (as in the shop's own template).
const slashDate = (ymd) => (/^\d{4}-\d{2}-\d{2}$/.test(ymd ?? '') ? ymd.split('-').reverse().join('/') : '');

function quotationDefinition(snapshot, { logo, signature }) {
  const t = snapshot.totals ?? {};
  const lines = snapshot.lines ?? [];
  const lineTotal = (l) => (l.taxable ?? 0) + (l.invoiceDiscountShare ?? 0);
  const rows = lines.map((l, i) => ({
    no: i + 1,
    ...withDiscount(splitDescription(l.description), l),
    qty: qtyOf(l),
    rate: inr(l.rate),
    total: inr(lineTotal(l)),
  }));
  const gst = (t.cgst ?? 0) + (t.sgst ?? 0) + (t.igst ?? 0);
  // Prices are before GST, so the total reconciles through one GST line rather than a tax block.
  const extraTotals = [
    ...(snapshot.invoiceDiscount?.amount ? [['Bill discount', `-${inr(snapshot.invoiceDiscount.amount)}`]] : []),
    ...(gst ? [['GST', inr(gst)]] : []),
    ...roundOffRow(t),
  ];
  const hsn = sharedHsn(lines);
  return document(snapshot, {
    logo,
    signature,
    title: 'QUOTATION',
    band: [
      ['Quotation No.', snapshot.number],
      ['Quotation Date', slashDate(snapshot.date)],
      ['Expiry Date', slashDate(snapshot.validUntil)],
      ...(hsn ? [['HSN CODE', hsn]] : []),
    ],
    before: [parties(snapshot)],
    middle: [
      itemsTable(rows, { subtotalQty: String(sum(lines, (l) => Number(l.quantity) || 0)), subtotal: inr(sum(lines, lineTotal)) }),
      ...(snapshot.notes ? [{ text: [{ text: 'Notes  ', bold: true }, snapshot.notes], fontSize: 9, margin: [0, 8, 0, 0] }] : []),
    ],
    total: { totalLabel: 'Total Amount', total: inr(t.total), extraTotals },
  });
}

function creditNoteDefinition(snapshot, { logo, signature }) {
  const t = snapshot.totals ?? {};
  const lines = snapshot.lines ?? [];
  const rows = lines.map((l, i) => ({ no: i + 1, ...splitDescription(l.description || l.hsnSac), qty: '', rate: '', total: inr(l.taxable) }));
  return document(snapshot, {
    logo,
    signature,
    title: 'CREDIT NOTE',
    band: [
      ['Credit Note No.', snapshot.number],
      ['Credit Note Date', date(snapshot.date)],
      ['Against Bill', snapshot.original?.number],
      ['Bill Date', date(snapshot.original?.date)],
    ],
    before: [
      parties(snapshot),
      { text: [{ text: 'Reason  ', bold: true }, snapshot.reason || '-'], fontSize: 9.5, margin: [0, 0, 0, 8] },
    ],
    middle: [itemsTable(rows, { subtotal: inr(t.taxable ?? sum(lines, (l) => l.taxable ?? 0)) })],
    aside: [taxBlock(snapshot)],
    total: { totalLabel: 'Credit Total', total: inr(t.total), extraTotals: [...taxTotalRows(snapshot, t), ...roundOffRow(t)] },
  });
}

function receiptVoucherDefinition(snapshot, { logo, signature }) {
  const t = snapshot.totals ?? {};
  const lines = snapshot.lines ?? [];
  const rows = lines.map((l, i) => ({ no: i + 1, name: `HSN/SAC ${l.hsnSac ?? ''}`.trim(), detail: '', qty: '', rate: '', total: inr(l.gross) }));
  return document(snapshot, {
    logo,
    signature,
    title: 'RECEIPT VOUCHER',
    band: [
      ['Voucher No.', snapshot.number],
      ['Voucher Date', date(snapshot.date)],
      ['Order No.', snapshot.against?.orderNo],
      ['Receipt No.', snapshot.receiptNo],
    ],
    before: [
      small('Reverse charge: No'),
      parties(snapshot),
      { text: `Advance for order ${snapshot.against?.orderNo ?? ''}, received with receipt ${snapshot.receiptNo ?? ''}`, fontSize: 9, margin: [0, 0, 0, 8] },
    ],
    middle: [itemsTable(rows, { subtotal: inr(t.gross) })],
    aside: [taxBlock(snapshot)],
    total: { totalLabel: 'Advance Received', total: inr(t.gross), extraTotals: roundOffRow(t) },
  });
}

const detailTable = (rows) => ({
  table: { widths: [110, '*'], body: rows.map(([k, v]) => [{ text: k, bold: true }, { text: String(v ?? ''), color: GREY }]) },
  layout: { hLineWidth: () => 0, vLineWidth: () => 0, paddingLeft: () => 0, paddingTop: () => 2, paddingBottom: () => 2 },
  fontSize: 10,
  margin: [0, 0, 0, 10],
});

function receiptDefinition(snapshot, { logo, signature }) {
  const against = snapshot.against?.invoiceNo
    ? `Payment for bill ${snapshot.against.invoiceNo}`
    : snapshot.against?.orderNo
      ? `Advance for order ${snapshot.against.orderNo}`
      : 'Advance payment';
  return document(snapshot, {
    logo,
    signature,
    title: 'RECEIPT',
    band: [
      ['Receipt No.', snapshot.number],
      ['Receipt Date', date(snapshot.date)],
      ['Mode', modeName(snapshot.mode)],
      ['Reference', snapshot.reference],
    ],
    before: [
      parties(snapshot, { billLabel: 'Received From', ship: false }),
      detailTable([['For', against], ...(snapshot.receivedOn ? [['Received on', date(snapshot.receivedOn)]] : [])]),
    ],
    total: { totalLabel: 'Amount Received', total: inr(snapshot.amount) },
  });
}

function refundDefinition(snapshot, { logo, signature }) {
  const r = snapshot.rvReversal;
  return document(snapshot, {
    logo,
    signature,
    title: 'REFUND VOUCHER',
    band: [
      ['Voucher No.', snapshot.number],
      ['Voucher Date', date(snapshot.date)],
      ['Mode', modeName(snapshot.mode)],
      ['Reference', snapshot.reference],
    ],
    before: [
      parties(snapshot, { billLabel: 'Paid To', ship: false }),
      detailTable([
        ...(snapshot.against?.orderNo ? [['Order', snapshot.against.orderNo]] : []),
        ['Reason', snapshot.reason || '-'],
      ]),
      ...(r
        ? [{ text: `GST on the advance reversed: CGST ${inr(r.cgst)}, SGST ${inr(r.sgst)}, IGST ${inr(r.igst)}`, fontSize: 9, color: GREY, margin: [0, 0, 0, 6] }]
        : []),
    ],
    total: { totalLabel: 'Amount Refunded', total: inr(snapshot.amount) },
  });
}

const BUILDERS = {
  invoice: invoiceDefinition,
  quotation: quotationDefinition,
  credit_note: creditNoteDefinition,
  receipt: receiptDefinition,
  receipt_voucher: receiptVoucherDefinition,
  refund: refundDefinition,
};

/** The pdfmake document definition of an issued document, from its snapshot alone. `logo` and `signature` are image data URLs. */
export function documentDefinition(snapshot, { logo, signature } = {}) {
  const build = BUILDERS[snapshot?.docType];
  if (!build) throw new Error(`No PDF layout for document type: ${snapshot?.docType}`);
  return build(snapshot, { logo, signature });
}
