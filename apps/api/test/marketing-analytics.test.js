import { test, expect } from 'vitest';
import { useTestDb } from './helpers/db.js';
import { buildTestApp, loginAs } from './helpers/app.js';
import { frontOfficeHelpers } from './helpers/frontOffice.js';
import { MarketingWeek } from '../src/modules/marketing/model.js';
import { Enquiry } from '../src/modules/enquiries/model.js';
import { aggregateWeeks, comparableWeeks, scoreMetric, buildScorecard, verdictOf } from '../src/modules/marketing/analytics.js';

const wk = (weekStart, o = {}) => ({ weekStart, platform: 'Instagram', handle: '@a', posts: 4, reels: 2, followersGained: 30, totalFollowers: 1000, reelViews: 4000, leads: 5, ...o });

test('aggregateWeeks sums handles per week, derives views per reel and skips zero reels', () => {
  const rows = [wk('2026-11-23'), wk('2026-11-23', { handle: '@b', reels: 0, reelViews: 100, totalFollowers: 500 }), wk('2026-11-16', { reels: 0 })];
  const weeks = aggregateWeeks(rows);
  expect(weeks.map((w) => w.weekStart)).toEqual(['2026-11-16', '2026-11-23']);
  expect(weeks[1]).toMatchObject({ posts: 8, reels: 2, totalFollowers: 1500, reelViews: 4100, viewsPerReel: 2050, leads: 10 });
  expect(weeks[0].viewsPerReel).toBeNull();
  expect(weeks[1]).toMatchObject({ accountCount: 2, accounts: ['Instagram|@a', 'Instagram|@b'] });
});

test('the same handle on Instagram and Facebook is two accounts in a week', () => {
  const [w] = aggregateWeeks([wk('2026-11-23'), wk('2026-11-23', { platform: 'Facebook' })]);
  expect(w).toMatchObject({ posts: 8, accountCount: 2, accounts: ['Facebook|@a', 'Instagram|@a'] });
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
test('scoreMetric: a missing value or baseline is no_data; only views per reel blames reels', () => {
  expect(scoreMetric({ value: null, target: 5, avg4: 1 }).status).toBe('no_data');
  expect(scoreMetric({ metric: 'posts', value: null, target: 5, avg4: 1 }).reason).toBe('No number this week');
  expect(scoreMetric({ metric: 'viewsPerReel', value: null, target: 5, avg4: 1 }).reason).toBe('No reels this week');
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
  expect(coverage).toEqual({ accounts: ['Instagram · @a'], missing: ['Instagram · @b'], new: [] });
  const card = buildScorecard(weeks, {});
  expect(card.find((m) => m.metric === 'totalFollowers')).toMatchObject({ value: 1000, previous: 1000, status: 'on_track' });
});
test('a handle added mid-window does not push the latest week to slipping', () => {
  const rows = [wk('2026-11-09'), wk('2026-11-16'), wk('2026-11-23'), wk('2026-11-23', { handle: '@b', posts: 9 })];
  const { weeks, coverage } = comparableWeeks(rows);
  expect(coverage).toEqual({ accounts: ['Instagram · @a'], missing: [], new: ['Instagram · @b'] });
  expect(weeks.map((w) => w.weekStart)).toEqual(['2026-11-09', '2026-11-16', '2026-11-23']);
  const posts = buildScorecard(weeks, {}).find((m) => m.metric === 'posts');
  expect(posts).toMatchObject({ value: 4, previous: 4, status: 'on_track' });
});
test('only new handles in the latest week leaves nothing to score', () => {
  const { weeks, coverage } = comparableWeeks([wk('2026-11-16'), wk('2026-11-23', { handle: '@b' })]);
  expect(coverage).toEqual({ accounts: [], missing: ['Instagram · @a'], new: ['Instagram · @b'] });
  expect(buildScorecard(weeks, {}).every((m) => m.status === 'no_data' && m.reason === 'Not enough weeks yet')).toBe(true);
});
test('missing means in the previous stored week but not the latest: a retired account stops being flagged', () => {
  const rows = [wk('2026-11-09'), wk('2026-11-09', { handle: '@old' }), wk('2026-11-16'), wk('2026-11-23')];
  expect(comparableWeeks(rows).coverage).toEqual({ accounts: ['Instagram · @a'], missing: [], new: [] });
});

test('with accounts missing or new, a metric with a goal waits; metrics without one are still scored like for like', () => {
  const rows = [wk('2026-11-16'), wk('2026-11-16', { handle: '@b' }), wk('2026-11-23'), wk('2026-11-23', { platform: 'Facebook', posts: 9 })];
  const { weeks, coverage } = comparableWeeks(rows);
  const waitingFor = [...coverage.missing, ...coverage.new];
  expect(waitingFor).toEqual(['Instagram · @b', 'Facebook · @a']);
  const card = buildScorecard(weeks, { posts: 4, reels: null, followersGained: null, viewsPerReel: null, leads: 1 }, { waitingFor });
  const byKey = Object.fromEntries(card.map((m) => [m.metric, m]));
  expect(byKey.posts).toMatchObject({ value: 4, target: 4, status: 'no_data', reason: 'Waiting for numbers from Instagram · @b and Facebook · @a' });
  expect(byKey.leads.status).toBe('no_data');
  expect(byKey.reels).toMatchObject({ status: 'on_track', reason: '2 is at or above the 4-week average of 2' });
  expect(byKey.totalFollowers.status).toBe('on_track');
  expect(verdictOf(card)).toMatchObject({ met: 3, total: 3 });
  expect(buildScorecard(weeks, { posts: 4 }).find((m) => m.metric === 'posts').status).toBe('on_track');
});

test('a zero target is met by zero; no reels is explained', () => {
  expect(scoreMetric({ value: 0, target: 0, avg4: 3 }).status).toBe('on_track');
  const weeks = aggregateWeeks([wk('2026-11-16'), wk('2026-11-23', { reels: 0 })]);
  const v = buildScorecard(weeks, {}).find((m) => m.metric === 'viewsPerReel');
  expect(v).toMatchObject({ value: null, status: 'no_data', reason: 'No reels this week' });
});

test('verdict text matches the badge: on track, mostly on track, needs attention', () => {
  const m = (status) => ({ metric: 'posts', status });
  expect(verdictOf([m('on_track'), m('on_track'), m('no_data')]).text).toBe('Marketing is on track: 2 of 2 goals met');
  expect(verdictOf([m('on_track'), m('on_track'), m('off_track')]).text).toBe('Marketing is mostly on track: 2 of 3 goals met');
  expect(verdictOf([m('on_track'), m('off_track')]).text).toBe('Marketing is mostly on track: 1 of 2 goals met');
  expect(verdictOf([m('on_track'), m('off_track'), m('slipping')]).text).toBe('Marketing needs attention: 1 of 3 goals met');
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
  expect(r.body.accounts).toEqual([{ id: 'Instagram|@a', platform: 'Instagram', handle: '@a', label: 'Instagram · @a' }, { id: 'Instagram|@b', platform: 'Instagram', handle: '@b', label: 'Instagram · @b' }]);
  expect(r.body.latestWeek).toBe('2026-11-23');
  const posts = r.body.scorecard.find((m) => m.metric === 'posts');
  expect(posts).toMatchObject({ value: 6, previous: 3, target: 6, status: 'on_track' });
  expect(r.body.verdict.total).toBeGreaterThan(0);
  expect(r.body.trend.map((t) => t.weekStart)).toEqual(['2026-11-16', '2026-11-23']);
  expect(r.body.worth.weeks).toEqual([
    { weekStart: '2026-11-16', leadsReported: 4, enquiries: 1, orders: 0 },
    { weekStart: '2026-11-23', leadsReported: 7, enquiries: 2, orders: 1 },
  ]);
  const one = await ops.agent.get('/v1/marketing/summary?handle=B');
  expect(one.status, JSON.stringify(one.body)).toBe(200);
  expect(one.body.trend).toHaveLength(2);
  expect(one.body.scorecard[0]).toMatchObject({ value: 1, target: null });
  expect(one.body.scoring).toBe('trend_only');
  expect((await ops.agent.get('/v1/marketing/summary?handle=%40%40B')).body.scorecard[0].value).toBe(1);
  expect((await ops.agent.get('/v1/marketing/summary?handle=a%20b')).status).toBe(400);
  expect((await ops.agent.get('/v1/marketing/summary?account=MySpace|@a')).status).toBe(400);
});

test('summary: one handle on Instagram and Facebook counts twice; only Instagram leads go to the worth check', async () => {
  const { ops, branchId } = await world();
  await seed(branchId, [
    { weekStart: '2026-11-16', leads: 5 },
    { weekStart: '2026-11-16', platform: 'Facebook', leads: 50 },
    { weekStart: '2026-11-23', leads: 5 },
    { weekStart: '2026-11-23', platform: 'Facebook', leads: 50 },
  ]);
  const r = await ops.agent.get('/v1/marketing/summary');
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  expect(r.body.accounts.map((a) => [a.id, a.label])).toEqual([['Facebook|@a', 'Facebook · @a'], ['Instagram|@a', 'Instagram · @a']]);
  expect(r.body.coverage).toEqual({ accounts: ['Facebook · @a', 'Instagram · @a'], missing: [], new: [] });
  expect(r.body.scorecard.find((m) => m.metric === 'posts').value).toBe(8);
  expect(r.body.worth.weeks.map((w) => w.leadsReported)).toEqual([5, 5]);
  const fb = await ops.agent.get('/v1/marketing/summary').query({ account: 'Facebook|@a' });
  expect(fb.status, JSON.stringify(fb.body)).toBe(200);
  expect(fb.body.scorecard.find((m) => m.metric === 'leads').value).toBe(50);
  expect(fb.body.worth.scope).toBe('not_instagram');
  const ig = await ops.agent.get('/v1/marketing/summary').query({ account: 'instagram|A' });
  expect(ig.body.scorecard.find((m) => m.metric === 'leads').value).toBe(5);
  expect(ig.body.worth.weeks.map((w) => w.leadsReported)).toEqual([5, 5]);
});

test('summary: empty, validation and permissions', async () => {
  const ops = await loginAs(app, { roles: ['operations'] });
  const designer = await loginAs(app, { roles: ['designer'] });
  const r = await ops.agent.get('/v1/marketing/summary');
  expect(r.status).toBe(200);
  expect(r.body).toMatchObject({ accounts: [], latestWeek: null, trend: [], worth: { weeks: [] } });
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
  expect(r.body.coverage).toEqual({ accounts: ['Instagram · @a', 'YouTube · @yt'], missing: ['Instagram · @b'], new: [] });
  expect(r.body.verdict.text).toContain('(no numbers yet for Instagram · @b this week)');
  expect(r.body.scorecard.find((m) => m.metric === 'totalFollowers').status).toBe('on_track');
  expect(r.body.trend.map((t) => t.accountCount)).toEqual([3, 2]);
  expect(r.body.trend[1].accounts).toEqual(['Instagram|@a', 'YouTube|@yt']);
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
  expect(r.body.coverage).toEqual({ accounts: ['Instagram · @a'], missing: [], new: ['Instagram · @new'] });
  expect(r.body.verdict.text).toBe('Marketing is on track: 5 of 5 goals met (Instagram · @new has no numbers for last week, so it is left out until next week)');
  expect(r.body.scorecard.find((m) => m.metric === 'posts')).toMatchObject({ value: 4, status: 'on_track' });
});

test('summary: with an account missing, goals wait and only scored metrics count in the verdict', async () => {
  const { admin, ops, branchId } = await world();
  await seed(branchId, [{ weekStart: '2026-11-16' }, { weekStart: '2026-11-16', handle: '@b' }, { weekStart: '2026-11-23' }]);
  const put = await admin.agent.put('/v1/settings').send({ marketingTargets: { posts: 4, reels: null, followersGained: null, viewsPerReel: null, leads: null } });
  expect(put.status, JSON.stringify(put.body)).toBe(200);
  const r = await ops.agent.get('/v1/marketing/summary');
  expect(r.body.scorecard.find((m) => m.metric === 'posts')).toMatchObject({ status: 'no_data', reason: 'Waiting for numbers from Instagram · @b' });
  expect(r.body.verdict).toMatchObject({ met: 4, total: 4 });
  expect(r.body.verdict.text).toBe('Marketing is on track: 4 of 4 goals met (no numbers yet for Instagram · @b this week)');
});

test('summary: an account filter with several accounts is scored on trend only; one account keeps the goals', async () => {
  const { admin, ops, branchId } = await world();
  await seed(branchId, [
    { weekStart: '2026-11-16', posts: 4 },
    { weekStart: '2026-11-16', handle: '@b', posts: 4 },
    { weekStart: '2026-11-23', posts: 4 },
    { weekStart: '2026-11-23', handle: '@b', posts: 4 },
  ]);
  const put = await admin.agent.put('/v1/settings').send({ marketingTargets: { posts: 40, reels: null, followersGained: null, viewsPerReel: null, leads: null } });
  expect(put.status, JSON.stringify(put.body)).toBe(200);
  const all = await ops.agent.get('/v1/marketing/summary');
  expect(all.body.scoring).toBe('goals');
  expect(all.body.scorecard.find((m) => m.metric === 'posts').target).toBe(40);
  for (const q of ['handle=%40a', 'account=Instagram%7C%40a']) {
    const r = await ops.agent.get(`/v1/marketing/summary?${q}`);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.scoring).toBe('trend_only');
    expect(r.body.scorecard.find((m) => m.metric === 'posts')).toMatchObject({ target: null, status: 'on_track' });
  }
  await MarketingWeek.deleteMany({ branchId, handle: '@b' });
  const one = await ops.agent.get('/v1/marketing/summary?handle=%40a');
  expect(one.body.scoring).toBe('goals');
  expect(one.body.scorecard.find((m) => m.metric === 'posts')).toMatchObject({ target: 40, status: 'off_track' });
});

test('verdictOf: nothing scored is "Not enough numbers yet to judge this week"; one goal is singular', () => {
  const m = (status, metric = 'posts') => ({ metric, status });
  expect(verdictOf([m('no_data'), m('on_track', 'totalFollowers')])).toEqual({ met: 0, total: 0, text: 'Not enough numbers yet to judge this week' });
  expect(verdictOf([m('on_track')]).text).toBe('Marketing is on track: 1 of 1 goal met');
});
