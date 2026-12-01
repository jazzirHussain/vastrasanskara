import { test, expect } from 'vitest';
import { useTestDb } from './helpers/db.js';
import { buildTestApp, loginAs } from './helpers/app.js';
import { frontOfficeHelpers } from './helpers/frontOffice.js';
import { MarketingWeek } from '../src/modules/marketing/model.js';
import { Enquiry } from '../src/modules/enquiries/model.js';
import { aggregateWeeks, comparableWeeks, scoreMetric, buildScorecard, verdictOf } from '../src/modules/marketing/analytics.js';

const wk = (weekStart, o = {}) => ({ weekStart, handle: '@a', posts: 4, reels: 2, followersGained: 30, totalFollowers: 1000, reelViews: 4000, leads: 5, ...o });

test('aggregateWeeks sums handles per week, derives views per reel and skips zero reels', () => {
  const rows = [wk('2026-11-23'), wk('2026-11-23', { handle: '@b', reels: 0, reelViews: 100, totalFollowers: 500 }), wk('2026-11-16', { reels: 0 })];
  const weeks = aggregateWeeks(rows);
  expect(weeks.map((w) => w.weekStart)).toEqual(['2026-11-16', '2026-11-23']);
  expect(weeks[1]).toMatchObject({ posts: 8, reels: 2, totalFollowers: 1500, reelViews: 4100, viewsPerReel: 2050, leads: 10 });
  expect(weeks[0].viewsPerReel).toBeNull();
});

test('scoreMetric with a target: on track, slipping at 80%, off track', () => {
  expect(scoreMetric({ value: 5, target: 5, avg4: 1 }).status).toBe('on_track');
  expect(scoreMetric({ value: 4, target: 5, avg4: 1 }).status).toBe('slipping');
  expect(scoreMetric({ value: 3, target: 5, avg4: 1 }).status).toBe('off_track');
});
test('scoreMetric without a target compares with the 4-week average (90% slipping)', () => {
  expect(scoreMetric({ value: 10, target: null, avg4: 10 }).status).toBe('on_track');
  expect(scoreMetric({ value: 9, target: null, avg4: 10 }).status).toBe('slipping');
  expect(scoreMetric({ value: 8, target: null, avg4: 10 }).status).toBe('off_track');
  expect(scoreMetric({ value: 0, target: null, avg4: 0 }).status).toBe('on_track');
});
test('scoreMetric: a missing value or baseline is no_data', () => {
  expect(scoreMetric({ value: null, target: 5, avg4: 1 }).status).toBe('no_data');
  expect(scoreMetric({ value: 3, target: null, avg4: null }).status).toBe('no_data');
});

test('a single week gives no_data everywhere and a plain verdict', () => {
  const card = buildScorecard(aggregateWeeks([wk('2026-11-23')]), {});
  expect(card).toHaveLength(6);
  expect(card.every((m) => m.status === 'no_data' && m.reason === 'Not enough weeks yet')).toBe(true);
  expect(verdictOf(card)).toMatchObject({ met: 0, total: 0 });
});

test('the scorecard never targets total followers and says "previous upload" across a gap', () => {
  const weeks = aggregateWeeks([wk('2026-11-02'), wk('2026-11-23', { totalFollowers: 1200 })]);
  const card = buildScorecard(weeks, { posts: 4, reels: null, followersGained: null, viewsPerReel: null, leads: null });
  const byKey = Object.fromEntries(card.map((m) => [m.metric, m]));
  expect(byKey.totalFollowers).toMatchObject({ target: null, value: 1200, previous: 1000, status: 'on_track' });
  expect(byKey.posts).toMatchObject({ target: 4, status: 'on_track' });
  expect(byKey.posts.reason).toContain('previous upload');
  expect(JSON.stringify(card)).not.toMatch(/NaN|Infinity/);
});

test('a handle missing from the latest week is not a follower collapse and is named', () => {
  const rows = [wk('2026-11-16'), wk('2026-11-16', { handle: '@b' }), wk('2026-11-23')];
  const { weeks, coverage } = comparableWeeks(rows);
  expect(coverage).toEqual({ handles: ['@a'], missing: ['@b'], new: [] });
  const card = buildScorecard(weeks, {});
  expect(card.find((m) => m.metric === 'totalFollowers')).toMatchObject({ value: 1000, previous: 1000, status: 'on_track' });
});
test('a handle added mid-window does not push the latest week to slipping', () => {
  const rows = [wk('2026-11-09'), wk('2026-11-16'), wk('2026-11-23'), wk('2026-11-23', { handle: '@b', posts: 9 })];
  const { weeks, coverage } = comparableWeeks(rows);
  expect(coverage).toEqual({ handles: ['@a'], missing: [], new: ['@b'] });
  expect(weeks.map((w) => w.weekStart)).toEqual(['2026-11-09', '2026-11-16', '2026-11-23']);
  const posts = buildScorecard(weeks, {}).find((m) => m.metric === 'posts');
  expect(posts).toMatchObject({ value: 4, previous: 4, status: 'on_track' });
});
test('only new handles in the latest week leaves nothing to score', () => {
  const { weeks, coverage } = comparableWeeks([wk('2026-11-16'), wk('2026-11-23', { handle: '@b' })]);
  expect(coverage).toEqual({ handles: [], missing: ['@a'], new: ['@b'] });
  expect(buildScorecard(weeks, {}).every((m) => m.status === 'no_data' && m.reason === 'Not enough weeks yet')).toBe(true);
});
test('a zero target is met by zero; no reels is explained', () => {
  expect(scoreMetric({ value: 0, target: 0, avg4: 3 }).status).toBe('on_track');
  const weeks = aggregateWeeks([wk('2026-11-16'), wk('2026-11-23', { reels: 0 })]);
  const v = buildScorecard(weeks, {}).find((m) => m.metric === 'viewsPerReel');
  expect(v).toMatchObject({ value: null, status: 'no_data', reason: 'No reels this week' });
});

test('verdict text', () => {
  const m = (status) => ({ metric: 'posts', status });
  expect(verdictOf([m('on_track'), m('on_track'), m('off_track')]).text).toBe('Marketing is on track: 2 of 3 goals met this week');
  expect(verdictOf([m('on_track'), m('off_track'), m('slipping')]).text).toBe('Marketing needs attention: 1 of 3 goals met this week');
  expect(verdictOf([m('on_track'), m('off_track')]).text).toBe('Marketing is on track: 1 of 2 goals met this week');
});

// --- route ---
useTestDb();
const app = buildTestApp();
const { world, addEnquiry } = frontOfficeHelpers(app);

async function seed(branchId, rows) {
  await MarketingWeek.insertMany(rows.map((r) => ({ branchId, platform: 'Instagram', upload: { at: new Date() }, ...wk(r.weekStart), ...r })));
}

test('summary: scorecard, targets, trend, handles and worth counts', async () => {
  const { admin, ops, branchId } = await world();
  await seed(branchId, [
    { weekStart: '2026-11-16', posts: 3, leads: 4 },
    { weekStart: '2026-11-16', handle: '@b', posts: 0, leads: 0 },
    { weekStart: '2026-11-23', posts: 5, leads: 6 },
    { weekStart: '2026-11-23', handle: '@b', posts: 1, leads: 1 },
  ]);
  const put = await admin.agent.put('/v1/settings').send({ marketingTargets: { posts: 6, reels: null, followersGained: null, viewsPerReel: null, leads: null } });
  expect(put.status, JSON.stringify(put.body)).toBe(200);
  // two Instagram enquiries in the week of 23 Nov (one converted), one other-source, one in the previous week
  let n = 0;
  const mk = (o) => ({ branchId, name: 'X', searchName: 'x', phone: `+91980000000${++n}`, enquiryDate: '2026-11-24', source: 'instagram', ...o });
  await Enquiry.insertMany([
    mk({}),
    mk({ enquiryDate: '2026-11-29', status: 'converted', isOpen: false, convertedOrderId: admin.user.branchId }),
    mk({ source: 'referral' }),
    mk({ enquiryDate: '2026-11-17' }),
    mk({ enquiryDate: '2026-11-30' }),
  ]);
  const r = await ops.agent.get('/v1/marketing/summary');
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  expect(r.body.handles).toEqual(['@a', '@b']);
  expect(r.body.latestWeek).toBe('2026-11-23');
  const posts = r.body.scorecard.find((m) => m.metric === 'posts');
  expect(posts).toMatchObject({ value: 6, previous: 3, target: 6, status: 'on_track' });
  expect(r.body.verdict.total).toBeGreaterThan(0);
  expect(r.body.trend.map((t) => t.weekStart)).toEqual(['2026-11-16', '2026-11-23']);
  expect(r.body.worth.weeks).toEqual([
    { weekStart: '2026-11-16', leadsReported: 4, enquiries: 1, orders: 0 },
    { weekStart: '2026-11-23', leadsReported: 7, enquiries: 2, orders: 1 },
  ]);
  const one = await ops.agent.get('/v1/marketing/summary?handle=@B');
  expect(one.body.trend).toHaveLength(2);
  expect(one.body.scorecard[0].status).not.toBe('no_data');
});

test('summary: empty, validation and permissions', async () => {
  const ops = await loginAs(app, { roles: ['operations'] });
  const designer = await loginAs(app, { roles: ['designer'] });
  const r = await ops.agent.get('/v1/marketing/summary');
  expect(r.status).toBe(200);
  expect(r.body).toMatchObject({ handles: [], latestWeek: null, trend: [], worth: { weeks: [] } });
  expect(r.body.scorecard.every((m) => m.status === 'no_data')).toBe(true);
  expect((await ops.agent.get('/v1/marketing/summary?weeks=3')).status).toBe(400);
  expect((await ops.agent.get('/v1/marketing/summary?weeks=53')).status).toBe(400);
  expect((await designer.agent.get('/v1/marketing/summary')).status).toBe(403);
});

test('summary: like-for-like coverage, Instagram-only leads, non-Instagram scope, weeks beyond data', async () => {
  const { ops, branchId } = await world();
  await seed(branchId, [
    { weekStart: '2026-11-16', leads: 4 },
    { weekStart: '2026-11-16', handle: '@b', leads: 10 },
    { weekStart: '2026-11-16', handle: '@yt', platform: 'YouTube', leads: 100 },
    { weekStart: '2026-11-23', leads: 6 },
    { weekStart: '2026-11-23', handle: '@yt', platform: 'YouTube', leads: 100 },
  ]);
  const r = await ops.agent.get('/v1/marketing/summary?weeks=52');
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  expect(r.body.coverage).toEqual({ handles: ['@a', '@yt'], missing: ['@b'], new: [] });
  expect(r.body.verdict.text).toContain('(no numbers yet for @b this week)');
  expect(r.body.scorecard.find((m) => m.metric === 'totalFollowers').status).toBe('on_track');
  expect(r.body.trend.map((t) => t.handleCount)).toEqual([3, 2]);
  expect(r.body.worth.scope).toBe('instagram');
  expect(r.body.worth.weeks.map((w) => w.leadsReported)).toEqual([14, 6]);
  const yt = await ops.agent.get('/v1/marketing/summary?handle=@yt');
  expect(yt.body.worth.scope).toBe('not_instagram');
  expect(yt.body.worth.weeks.every((w) => w.leadsReported === null)).toBe(true);
});

test('summary: a new account is named and the others are still scored', async () => {
  const { ops, branchId } = await world();
  await seed(branchId, [
    { weekStart: '2026-11-16' },
    { weekStart: '2026-11-23' },
    { weekStart: '2026-11-23', handle: '@new', posts: 50 },
  ]);
  const r = await ops.agent.get('/v1/marketing/summary');
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  expect(r.body.coverage).toEqual({ handles: ['@a'], missing: [], new: ['@new'] });
  expect(r.body.verdict.text).toContain('(new: @new \u2014 scored from next week)');
  expect(r.body.scorecard.find((m) => m.metric === 'posts')).toMatchObject({ value: 4, status: 'on_track' });
});
