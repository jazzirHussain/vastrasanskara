import { test, expect } from 'vitest';
import { branchPatchSchema } from '../src/schemas/branch.js';

const valid = (website) =>
  branchPatchSchema.safeParse({ website }).success;

test('the business website accepts a bare domain, a URL with a scheme, or none', () => {
  expect(valid('www.vastrasanskara.com')).toBe(true);
  expect(valid('https://vastrasanskara.com/shop')).toBe(true);
  expect(valid(null)).toBe(true);
});

test('the business website refuses text that is not a web address', () => {
  expect(valid('not a site')).toBe(false);
  expect(valid('vastrasanskara')).toBe(false);
});
