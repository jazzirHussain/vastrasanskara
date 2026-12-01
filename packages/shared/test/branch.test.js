import { test, expect } from 'vitest';
import { branchPatchSchema } from '../src/schemas/branch.js';

const prefixes = { invoice: 'INV', creditNote: 'CN', receiptVoucher: 'RV', receipt: 'RCPT', refund: 'RF', expense: 'EXP', order: 'VS/ORD', quotation: 'V/QO' };
const bank = { accountName: 'Vastrasanskara', accountNumber: '015663400001413', ifsc: 'YESB0000156', bankName: 'Yes Bank, Malleswaram' };
const issuePaths = (r) => r.error.issues.map((i) => i.path.join('.'));

test('accepts PAN, bank, terms, signature and quotation prefix', () => {
  const r = branchPatchSchema.safeParse({ pan: 'BYBPR1438K', bank, invoiceTerms: '1. x', signatureKey: null, prefixes });
  expect(r.success).toBe(true);
  expect(r.data.bank).toEqual(bank);
});
test('prefixes without quotation still parse', () => {
  const { quotation, ...rest } = prefixes;
  expect(branchPatchSchema.safeParse({ prefixes: rest }).success).toBe(true);
});
test('PAN and IFSC are uppercased', () => {
  const r = branchPatchSchema.parse({ pan: 'bybpr1438k', bank: { ...bank, ifsc: 'yesb0000156' } });
  expect(r.pan).toBe('BYBPR1438K');
  expect(r.bank.ifsc).toBe('YESB0000156');
});
test('rejects bad PAN, IFSC, account number, quotation prefix, long terms', () => {
  expect(issuePaths(branchPatchSchema.safeParse({ pan: 'BYBPR1438' }))).toContain('pan');
  expect(issuePaths(branchPatchSchema.safeParse({ bank: { ...bank, ifsc: 'YESB1000156' } }))).toContain('bank.ifsc');
  expect(issuePaths(branchPatchSchema.safeParse({ bank: { ...bank, accountNumber: '12ab' } }))).toContain('bank.accountNumber');
  expect(issuePaths(branchPatchSchema.safeParse({ prefixes: { ...prefixes, quotation: 'V/QO/LONG' } }))).toContain('prefixes.quotation');
  expect(issuePaths(branchPatchSchema.safeParse({ invoiceTerms: 'x'.repeat(1001) }))).toContain('invoiceTerms');
});
