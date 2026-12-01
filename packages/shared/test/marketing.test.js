import { test, expect } from 'vitest';
import { mondayOf, parseMarketingRow } from '../src/schemas/marketing.js';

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
