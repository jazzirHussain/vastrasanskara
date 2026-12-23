import { test, expect } from 'vitest';
import { computeInvoice } from '../src/gst.js';

const flat = (rateBp) => [{ upToUnitPrice: null, rateBp }];
const line = (o) => ({ key: 'a', quantity: 2, rate: 10000, gstSlabs: flat(500), hsnSac: '6109', ...o });

test('gstExcluded: no tax on any line, the total is the taxable amount', () => {
  const calc = computeInvoice({ lines: [line(), line({ key: 'b', rate: 5050 })], interState: false, gstExcluded: true });
  for (const l of calc.lines) {
    expect(l.rateBp).toBe(0);
    expect([l.cgst, l.sgst, l.igst]).toEqual([0, 0, 0]);
    expect(l.total).toBe(l.taxable);
  }
  expect(calc.totals.tax).toBe(0);
  expect(calc.totals.total).toBe(calc.totals.taxable + calc.totals.roundOff);
  expect(calc.totals.taxable).toBe(20000 + 10100);
  expect(calc.taxSummary.every((g) => g.rateBp === 0 && g.cgst + g.sgst + g.igst === 0)).toBe(true);
});

test('gstExcluded: a line whose slab would not cover it still computes (no GST to pick)', () => {
  const badSlabs = [{ upToUnitPrice: 100, rateBp: 500 }]; // last slab must be open-ended: normally refused
  expect(() => computeInvoice({ lines: [line({ gstSlabs: badSlabs })], interState: false })).toThrow();
  const calc = computeInvoice({ lines: [line({ gstSlabs: badSlabs })], interState: false, gstExcluded: true });
  expect(calc.totals.tax).toBe(0);
});

test('gstExcluded defaults to off: the same bill still carries GST', () => {
  const calc = computeInvoice({ lines: [line()], interState: true });
  expect(calc.lines[0].rateBp).toBe(500);
  expect(calc.totals.igst).toBe(1000);
  expect(calc.totals.tax).toBe(1000);
});
