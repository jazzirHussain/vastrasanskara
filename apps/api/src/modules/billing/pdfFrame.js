// The Vastra Sanskara document frame: pure pdfmake building blocks shared by every printed document.
// Each takes formatted strings or a stored snapshot and returns pdfmake nodes. Snapshots issued before
// M10 have no pan, bank, invoiceTerms, signatureKey or quotation, so every field here is optional.

export const GOLD = '#C9A44C';
export const NAVY = '#1F2A44';
export const BAND = '#F6EFE2';
export const PANEL = '#EEDFD3';
const GREY = '#6B6B6B';

// Page geometry (A4, render.js margins [40, 40, 40, 48]); the double rule sits 20pt in from the edge.
const PAGE_WIDTH = 595.28;
const MARGIN = 40;
const INSET = 20;
const RULE_GAP = 3;
const WIDTH = PAGE_WIDTH - 2 * MARGIN;
// Full-width rules and bands run from the inner border line to the inner border line.
const BLEED = MARGIN - INSET - RULE_GAP;

const str = (v) => String(v ?? '').trim();
const present = (...values) => values.map(str).filter(Boolean);

const bleedRule = (margin = [0, 0, 0, 0]) => ({
  canvas: [{ type: 'line', x1: -BLEED, y1: 0, x2: WIDTH + BLEED, y2: 0, lineWidth: 0.8, lineColor: GOLD }],
  margin,
});

// --- Border ------------------------------------------------------------------------------------

// A scroll curling out of a corner: a spiral, a diamond on the corner and a ruled tick along each edge.
function cornerOrnament(x, y, sx, sy) {
  const cx = x + 8 * sx;
  const cy = y + 8 * sy;
  const spiral = [];
  for (let i = 0; i <= 40; i += 1) {
    const t = (i / 40) * 2.2 * Math.PI;
    const r = 0.8 + 0.75 * t;
    spiral.push({ x: cx - sx * r * Math.cos(t), y: cy - sy * r * Math.sin(t) });
  }
  const d = 2.4;
  const dx = x + 1 * sx;
  const dy = y + 1 * sy;
  const tick = (ax, ay, bx, by) => ({ type: 'line', x1: ax, y1: ay, x2: bx, y2: by, lineWidth: 0.6, lineColor: GOLD });
  const dot = (ex, ey) => ({ type: 'ellipse', x: ex, y: ey, r1: 1.4, r2: 1.4, color: GOLD });
  return [
    { type: 'polyline', points: spiral, lineWidth: 0.8, lineColor: GOLD },
    {
      type: 'polyline', closePath: true, color: GOLD, lineColor: GOLD, lineWidth: 0.1,
      points: [{ x: dx, y: dy - d }, { x: dx + d, y: dy }, { x: dx, y: dy + d }, { x: dx - d, y: dy }],
    },
    tick(x + 30 * sx, y + 4 * sy, x + 66 * sx, y + 4 * sy),
    dot(x + 48 * sx, y + 4 * sy),
    tick(x + 4 * sx, y + 30 * sy, x + 4 * sx, y + 66 * sy),
    dot(x + 4 * sx, y + 48 * sy),
  ];
}

/** The page background: a gold double rule inset 20pt with an ornament in each corner. */
export function pageBorder(currentPage, pageSize) {
  const w = pageSize?.width ?? PAGE_WIDTH;
  const h = pageSize?.height ?? 841.89;
  const o = INSET;
  const i = INSET + RULE_GAP;
  const c = i + 3; // ornaments sit just inside the inner rule
  return {
    canvas: [
      { type: 'rect', x: o, y: o, w: w - 2 * o, h: h - 2 * o, lineWidth: 1.2, lineColor: GOLD },
      { type: 'rect', x: i, y: i, w: w - 2 * i, h: h - 2 * i, lineWidth: 0.5, lineColor: GOLD },
      ...cornerOrnament(c, c, 1, 1),
      ...cornerOrnament(w - c, c, -1, 1),
      ...cornerOrnament(c, h - c, 1, -1),
      ...cornerOrnament(w - c, h - c, -1, -1),
    ],
  };
}

// --- Header ------------------------------------------------------------------------------------

const PANEL_SIZE = 120;

function logoPanel(logo) {
  const panel = { canvas: [{ type: 'rect', x: 0, y: 0, w: PANEL_SIZE, h: PANEL_SIZE, r: 8, color: PANEL }] };
  if (!logo) return { stack: [panel], width: PANEL_SIZE };
  return {
    stack: [panel, { image: logo, fit: [110, 110], alignment: 'center', margin: [0, 5 - PANEL_SIZE, 0, 0] }],
    width: PANEL_SIZE,
  };
}

const sellerAddress = (s) => {
  const a = s.address ?? {};
  return present(a.line1, a.line2, a.city, s.stateName, a.pincode).join(', ');
};

/** Logo panel, the business name in navy serif, PAN/GSTIN, phone · email · website, address and the document title. */
export function header(snapshot, { logo, title } = {}) {
  const s = snapshot?.seller ?? {};
  const ids = [];
  if (str(s.pan)) ids.push({ text: 'Pan No  ', bold: true }, { text: str(s.pan) });
  if (str(s.gstin)) ids.push({ text: `${ids.length ? '      ' : ''}GSTIN  `, bold: true }, { text: str(s.gstin) });
  const contact = present(s.phone, s.email, s.website).join('   ·   ');
  const address = sellerAddress(s);
  return {
    columns: [
      logoPanel(logo),
      {
        width: '*',
        stack: [
          {
            columns: [
              { text: s.legalName ?? '', font: 'NotoSerif', fontSize: 22, color: NAVY, width: '*', margin: [0, 18, 0, 6] },
              { text: str(title).toUpperCase(), bold: true, fontSize: 13, color: NAVY, alignment: 'right', width: 'auto' },
            ],
            columnGap: 8,
          },
          ...(ids.length ? [{ text: ids, fontSize: 9, margin: [0, 0, 0, 4] }] : []),
          ...(contact ? [{ text: contact, fontSize: 10, margin: [0, 0, 0, 4] }] : []),
          ...(address ? [{ text: address, fontSize: 9 }] : []),
        ],
      },
    ],
    columnGap: 18,
    margin: [0, 0, 0, 14],
  };
}

// --- Details band ------------------------------------------------------------------------------

/** Up to four label/value columns between hairline gold rules. */
export function detailsBand(fields = []) {
  const cols = fields.slice(0, 4).map(([label, value]) => ({
    width: '*',
    stack: [{ text: str(label), bold: true, fontSize: 9.5 }, { text: str(value), fontSize: 9.5, margin: [0, 3, 0, 0] }],
  }));
  while (cols.length < 4) cols.push({ width: '*', text: '' });
  return {
    stack: [bleedRule([0, 0, 0, 10]), { columns: cols, columnGap: 10 }, bleedRule([0, 10, 0, 0])],
  };
}

// --- Parties -----------------------------------------------------------------------------------

const partyAddress = (a = {}) => present(a.line1, a.line2, present(a.city, a.pincode).join(' '));

/** Bill To and Ship To, split by a gold vertical rule; `ship: false` leaves Ship To out (receipts and refunds). */
export function parties(snapshot, { billLabel = 'Bill To', shipLabel = 'Ship To', ship: showShip = true } = {}) {
  const c = snapshot?.customer ?? null;
  const ship = snapshot?.shipTo ?? c;
  const place = snapshot?.placeOfSupply?.stateName ?? c?.stateName;
  const bill = [
    { text: billLabel, bold: true, fontSize: 10.5 },
    ...(c ? [{ text: str(c.name), fontSize: 10.5, margin: [0, 2, 0, 1] }] : []),
    ...partyAddress(c?.address).map((text) => ({ text, fontSize: 9 })),
    ...(c?.gstin ? [{ text: [{ text: 'GSTIN ', bold: true }, c.gstin], fontSize: 9 }] : []),
    ...(place ? [{ text: [{ text: 'Place of Supply ', bold: true }, place], fontSize: 9 }] : []),
  ];
  const shipStack = [
    { text: shipLabel, bold: true, fontSize: 10.5 },
    ...(ship ? [{ text: str(ship.name), fontSize: 10.5, margin: [0, 2, 0, 1] }] : []),
    ...partyAddress(ship?.address).map((text) => ({ text, fontSize: 9 })),
  ];
  return {
    table: showShip ? { widths: ['*', '*'], body: [[{ stack: bill }, { stack: shipStack }]] } : { widths: ['*'], body: [[{ stack: bill }]] },
    layout: {
      hLineWidth: () => 0,
      vLineWidth: (i) => (showShip && i === 1 ? 0.8 : 0),
      vLineColor: () => GOLD,
      paddingLeft: (i) => (i === 0 ? BLEED : 14),
      paddingRight: (i) => (i === 1 ? BLEED : 14),
      paddingTop: () => 8,
      paddingBottom: () => 8,
    },
    margin: [-BLEED, 0, -BLEED, 0],
  };
}

// --- Items -------------------------------------------------------------------------------------

const bandCell = (text, extra = {}) => ({ text: str(text), fillColor: BAND, ...extra });

/** Items with a beige header band, grey detail lines under each name and a beige SUBTOTAL band. */
export function itemsTable(rows = [], { subtotalQty = '', subtotal = '' } = {}) {
  const head = [
    bandCell('No', { alignment: 'center' }), bandCell('ITEMS/SERVICES'), bandCell('Qty.'),
    bandCell('Rate'), bandCell('Total', { alignment: 'right' }),
  ];
  const body = rows.map((r) => [
    { text: str(r.no), alignment: 'center' },
    {
      stack: [
        { text: str(r.name), fontSize: 10 },
        ...(str(r.detail) ? [{ text: str(r.detail), fontSize: 8, color: GREY, margin: [0, 2, 0, 0] }] : []),
      ],
    },
    { text: str(r.qty) },
    { text: str(r.rate) },
    { text: str(r.total), alignment: 'right' },
  ]);
  const foot = [
    bandCell(''), bandCell('SUBTOTAL', { bold: true }), bandCell(subtotalQty, { bold: true }),
    bandCell(''), bandCell(subtotal, { bold: true, alignment: 'right' }),
  ];
  return {
    table: { headerRows: 1, dontBreakRows: true, widths: [40, '*', 60, 70, 80], body: [head, ...body, foot] },
    layout: {
      hLineWidth: () => 0,
      vLineWidth: () => 0,
      paddingLeft: (i) => (i === 0 ? BLEED : 6),
      paddingRight: (i, node) => (i === node.table.widths.length - 1 ? BLEED : 6),
      paddingTop: (i, node) => (i === 0 || i === node.table.body.length - 1 ? 9 : i === 1 ? 8 : 5),
      paddingBottom: (i, node) => (i === 0 || i === node.table.body.length - 1 ? 9 : 6),
    },
    fontSize: 9.5,
    margin: [-BLEED, 0, -BLEED, 0],
  };
}

// --- Closing -----------------------------------------------------------------------------------

function termsBlock(seller) {
  const lines = String(seller.invoiceTerms ?? '').split('\n').map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return [];
  return [
    { text: 'Terms & Conditions', fontSize: 10, margin: [0, 0, 0, 3] },
    ...lines.map((text) => ({ text, fontSize: 8.5, color: GREY })),
  ];
}

function bankBlock(seller) {
  const b = seller.bank ?? {};
  const rows = [
    ['Name', b.accountName], ['IFSC', b.ifsc], ['Account No', b.accountNumber], ['Bank Name', b.bankName],
  ].filter(([, v]) => str(v));
  if (!rows.length) return [];
  return [
    { text: 'Bank Details', fontSize: 10, margin: [0, 8, 0, 3] },
    {
      table: { widths: [70, '*'], body: rows.map(([k, v]) => [{ text: k, bold: true }, { text: str(v), color: GREY }]) },
      layout: { hLineWidth: () => 0, vLineWidth: () => 0, paddingLeft: () => 0, paddingRight: () => 4, paddingTop: () => 1.5, paddingBottom: () => 1.5 },
      fontSize: 9,
    },
  ];
}

const SIGN_W = 230;
const SIGN_H = 74;

function signatureBox(seller, signature) {
  return {
    stack: [
      { canvas: [{ type: 'rect', x: 0, y: 0, w: SIGN_W, h: SIGN_H, r: 8, lineWidth: 0.8, lineColor: GOLD }] },
      {
        margin: [0, -SIGN_H, 0, 0],
        stack: [
          signature
            ? { image: signature, fit: [120, 42], alignment: 'center', margin: [0, 6, 0, 2] }
            : { text: '', margin: [0, 42, 0, 0] },
          { text: 'Signature', bold: true, alignment: 'center', fontSize: 9 },
          { text: str(seller.legalName), alignment: 'center', fontSize: 9 },
        ],
      },
    ],
    width: SIGN_W,
  };
}

/** Terms and bank details on the left (under any `aside` nodes, such as a tax block); totals, the amount in words and the signature box on the right. */
export function closing(snapshot, { totalLabel = 'Total Amount', total = '', words = '', signature, extraTotals = [], aside = [] } = {}) {
  const s = snapshot?.seller ?? {};
  const extras = extraTotals.length
    ? [{
        table: { widths: ['*', 'auto'], body: extraTotals.map(([k, v]) => [{ text: str(k) }, { text: str(v), alignment: 'right' }]) },
        layout: { hLineWidth: () => 0, vLineWidth: () => 0, paddingLeft: () => 0, paddingRight: () => 0, paddingTop: () => 1, paddingBottom: () => 1 },
        fontSize: 9,
        margin: [0, 0, 0, 4],
      }]
    : [];
  const right = [
    ...extras,
    {
      table: {
        widths: ['*', 'auto'],
        body: [[{ text: str(totalLabel), bold: true, fontSize: 12 }, { text: str(total), bold: true, fontSize: 12, alignment: 'right' }]],
      },
      layout: {
        hLineWidth: () => 0.8, vLineWidth: () => 0, hLineColor: () => GOLD,
        paddingLeft: () => 0, paddingRight: () => 0, paddingTop: () => 5, paddingBottom: () => 5,
      },
    },
    { text: 'Total Amount (in words)', bold: true, fontSize: 9.5, margin: [0, 6, 0, 2] },
    { text: str(words), fontSize: 9, color: GREY, margin: [0, 0, 0, 6] },
    signatureBox(s, signature),
  ];
  return {
    columns: [
      { width: '*', stack: [...aside, ...termsBlock(s), ...bankBlock(s)] },
      { width: SIGN_W, stack: right },
    ],
    columnGap: 30,
    margin: [0, 10, 0, 0],
    unbreakable: true,
  };
}

// --- Document ----------------------------------------------------------------------------------

/** A document definition in the frame: the border as the page background, navy text. */
export function frame(snapshot, content) {
  return {
    info: { title: present(snapshot?.title, snapshot?.number).join(' ') },
    background: pageBorder,
    content,
    defaultStyle: { color: NAVY },
  };
}
