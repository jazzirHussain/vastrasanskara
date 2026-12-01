import { test, expect } from 'vitest';
import { MARKETING_COLUMNS, mondayOf, normaliseHandle, parseMarketingRow } from '../src/schemas/marketing.js';

test('any day moves to its Monday', () => {
  expect(mondayOf('2026-11-30')).toBe('2026-11-30');
  expect(mondayOf('2026-12-06')).toBe('2026-11-30');
  expect(mondayOf('2026-12-07')).toBe('2026-12-07');
});

test('a row is read or its bad columns are named', () => {
  const ok = { weekStart: '03/12/2026', platform: 'youtube', handle: ' @A ', posts: '4', reels: 0, followersGained: 1, totalFollowers: 10, reelViews: 0, leads: 0 };
  expect(parseMarketingRow(ok).data).toMatchObject({ weekStart: '2026-11-30', platform: 'YouTube', handle: '@a', posts: 4, stories: null, notes: '' });
  expect(parseMarketingRow({ ...ok, posts: 1.5, reach: 'x' }).errors.map((e) => e.column)).toEqual(['Posts published', 'Reach']);
});

test('missing handle, unknown platform, negative and text counts name their columns', () => {
  const ok = { weekStart: '2026-11-30', platform: 'Instagram', handle: '@a', posts: 1, reels: 1, followersGained: 1, totalFollowers: 1, reelViews: 1, leads: 1 };
  const cols = (o) => parseMarketingRow({ ...ok, ...o }).errors.map((e) => e.column);
  expect(cols({ handle: '' })).toEqual(['Handle']);
  expect(cols({ platform: 'MySpace' })).toEqual(['Platform']);
  expect(cols({ reels: -1 })).toEqual(['Reels published']);
  expect(cols({ leads: 'lots' })).toEqual(['Leads generated']);
  expect(cols({ weekStart: 'soon' })).toEqual(['Week starting']);
});

test('a handle always has one leading @ and is lower-cased; empty or spaced handles are refused', () => {
  expect(normaliseHandle('VastraSanskara')).toBe('@vastrasanskara');
  expect(normaliseHandle(' @@VS_Bridal ')).toBe('@vs_bridal');
  expect(normaliseHandle('@')).toBeNull();
  expect(normaliseHandle('  ')).toBeNull();
  expect(normaliseHandle('vastra sanskara')).toBeNull();
  const ok = { weekStart: '2026-11-30', platform: 'Instagram', handle: 'vastrasanskara', posts: 1, reels: 1, followersGained: 1, totalFollowers: 1, reelViews: 1, leads: 1 };
  expect(parseMarketingRow(ok).data.handle).toBe('@vastrasanskara');
  expect(parseMarketingRow({ ...ok, handle: '@' }).errors.map((e) => e.column)).toEqual(['Handle']);
  expect(parseMarketingRow({ ...ok, handle: 'vastra sanskara' }).errors.map((e) => e.column)).toEqual(['Handle']);
});

test('a row whose Notes start with EXAMPLE is skipped, not read', () => {
  const ok = { weekStart: '2026-11-30', platform: 'Instagram', handle: '@a', posts: 1, reels: 1, followersGained: 1, totalFollowers: 1, reelViews: 1, leads: 1 };
  expect(parseMarketingRow({ ...ok, notes: 'EXAMPLE: copy the layout' })).toEqual({ data: null, errors: [], example: true });
  expect(parseMarketingRow({ ...ok, notes: ' EXAMPLE: row', posts: 'x' })).toMatchObject({ data: null, errors: [], example: true });
  expect(parseMarketingRow({ ...ok, notes: 'An example of a good week' }).data).toBeTruthy();
  const example = Object.fromEntries(MARKETING_COLUMNS.map((c) => [c.key, c.example]));
  expect(parseMarketingRow(example).example).toBe(true);
});

test('only the exact, case-sensitive EXAMPLE: prefix marks an example row', () => {
  const ok = { weekStart: '2026-11-30', platform: 'Instagram', handle: '@a', posts: 4, reels: 2, followersGained: 3, totalFollowers: 100, reelViews: 10, leads: 1 };
  expect(parseMarketingRow({ ...ok, notes: 'EXAMPLE: x' }).example).toBe(true);
  expect(parseMarketingRow({ ...ok, notes: 'Example of a great week' }).data).toBeTruthy();
  expect(parseMarketingRow({ ...ok, notes: 'example: x' }).data).toBeTruthy();
  expect(MARKETING_COLUMNS.find((c) => c.key === 'notes').example.startsWith('EXAMPLE:')).toBe(true);
});
