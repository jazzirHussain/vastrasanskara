import { test, expect } from 'vitest';
import { can, permissionsFor, PERMISSIONS } from '../src/permissions.js';
test('designer cannot see money', () => {
  expect(can(['designer'], 'money.view')).toBe(false);
  expect(can(['designer'], 'production.update')).toBe(true);
});
test('operations cannot update production', () => { expect(can(['operations'], 'production.update')).toBe(false); });
test('roles union', () => { expect(can(['operations', 'designer'], 'money.view')).toBe(true); });
test('admin has everything', () => {
  const all = permissionsFor(['admin']);
  for (const p of Object.values(PERMISSIONS)) expect(all.has(p)).toBe(true);
});
test('unknown role', () => { expect(() => permissionsFor(['ceo'])).toThrow('Unknown role: ceo'); });
test('workshop.manage for admin and operations only', () => {
  expect(can(['admin'], 'workshop.manage')).toBe(true);
  expect(can(['operations'], 'workshop.manage')).toBe(true);
  expect(can(['designer'], 'workshop.manage')).toBe(false);
});
test('catalog.manage is admin only', () => {
  expect(can(['admin'], 'catalog.manage')).toBe(true);
  expect(can(['operations'], 'catalog.manage')).toBe(false);
  expect(can(['designer'], 'catalog.manage')).toBe(false);
});
test('designers draft and issue bills for their own orders, but no other billing permission', () => {
  const mine = permissionsFor(['designer']);
  expect(mine.has('billing.draft')).toBe(true);
  expect(mine.has('billing.issue')).toBe(true);
  for (const p of ['money.view', 'billing.cancel', 'payments.record', 'discounts.give', 'periods.lock', 'audit.verify', 'catalog.manage']) {
    expect(mine.has(p)).toBe(false);
  }
});
test('designers take orders (orders.take) without the order-editing permission', () => {
  expect(can(['designer'], 'orders.take')).toBe(true);
  expect(can(['designer'], 'orders.write')).toBe(false);
  expect(can(['operations'], 'orders.take')).toBe(true);
});
test('expenses.view is for admin and operations only', () => {
  expect(can(['admin'], 'expenses.view')).toBe(true);
  expect(can(['operations'], 'expenses.view')).toBe(true);
  expect(can(['designer'], 'expenses.view')).toBe(false);
});
test('designers have no expense permission', () => {
  const mine = permissionsFor(['designer']);
  expect(mine.has('expenses.view')).toBe(false);
  expect(mine.has('expenses.write')).toBe(false);
});
test('stock.view is for admin and operations', () => {
  expect(can(['admin'], 'stock.view')).toBe(true);
  expect(can(['operations'], 'stock.view')).toBe(true);
  expect(can(['designer'], 'stock.view')).toBe(false);
});
test('costing.view is admin only', () => {
  expect(can(['admin'], 'costing.view')).toBe(true);
  expect(can(['operations'], 'costing.view')).toBe(false);
  expect(can(['designer'], 'costing.view')).toBe(false);
});
test('enquiries and booking are for admin, operations and designers', () => {
  for (const p of ['enquiries.write', 'appointments.write']) {
    expect(can(['admin'], p)).toBe(true);
    expect(can(['operations'], p)).toBe(true);
    expect(can(['designer'], p)).toBe(true);
  }
});
test('every role holds appointments.own', () => {
  for (const role of ['admin', 'operations', 'designer']) expect(can([role], 'appointments.own')).toBe(true);
});
test('designers only have stock.consume.own', () => {
  const mine = permissionsFor(['designer']);
  expect(mine.has('stock.consume.own')).toBe(true);
  expect(mine.has('stock.write')).toBe(false);
  expect(mine.has('stock.view')).toBe(false);
  expect(mine.has('costing.view')).toBe(false);
});
test('imports.run is admin only', () => {
  expect(PERMISSIONS.IMPORTS_RUN).toBe('imports.run');
  expect(can(['admin'], 'imports.run')).toBe(true);
  expect(can(['operations'], 'imports.run')).toBe(false);
  expect(can(['designer'], 'imports.run')).toBe(false);
});

test('designers take appointments and enquiries but have no money or settings', () => {
  for (const p of ['appointments.write', 'appointments.own', 'enquiries.write']) expect(can(['designer'], p)).toBe(true);
  for (const p of ['money.view', 'settings.edit', 'orders.read.all', 'orders.write', 'customers.write']) expect(can(['designer'], p)).toBe(false);
});
test('marketing role has only the marketing tab and its upload', () => {
  expect([...permissionsFor(['marketing'])].sort()).toEqual(['marketing.view', 'marketing.write']);
  expect(can(['marketing'], 'marketing.view')).toBe(true);
  expect(can(['marketing'], 'marketing.write')).toBe(true);
});
test('marketing permissions are for admin, operations and marketing only', () => {
  for (const p of ['marketing.view', 'marketing.write']) {
    expect(can(['admin'], p)).toBe(true);
    expect(can(['operations'], p)).toBe(true);
    expect(can(['designer'], p)).toBe(false);
  }
});
