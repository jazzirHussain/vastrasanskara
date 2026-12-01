// Marketing scorecard, trends and verdict: pure functions over the stored weekly rows (no database).
import { addDaysYmd } from '@vs/shared';

const NOT_ENOUGH = 'Not enough weeks yet';

/** Scorecard metrics in display order. `targeted` metrics can have a goal in settings. */
export const SCORECARD_METRICS = Object.freeze([
  { metric: 'posts', label: 'Posts published', targeted: true },
  { metric: 'reels', label: 'Reels published', targeted: true },
  { metric: 'followersGained', label: 'Followers gained', targeted: true },
  { metric: 'viewsPerReel', label: 'Views per reel', targeted: true },
  { metric: 'leads', label: 'Leads generated', targeted: true },
  // Scored on its trend only: nobody sets a goal for the running total.
  { metric: 'totalFollowers', label: 'Total followers', targeted: false },
]);

const SUMMED = ['posts', 'reels', 'followersGained', 'totalFollowers', 'reelViews', 'leads'];

/** Views per reel; null when no reels were published (never a division by zero). */
const perReel = (views, reels) => (reels > 0 ? Math.round(views / reels) : null);

/**
 * One entry per stored weekStart, oldest first. Counts (and total followers) are summed across
 * the rows' handles; derived figures are computed from those sums.
 */
export function aggregateWeeks(rows) {
  const byWeek = new Map();
  for (const row of rows) {
    const w = byWeek.get(row.weekStart) ?? { weekStart: row.weekStart, handles: new Set(), ...Object.fromEntries(SUMMED.map((k) => [k, 0])) };
    for (const k of SUMMED) w[k] += row[k] ?? 0;
    w.handles.add(row.handle);
    byWeek.set(row.weekStart, w);
  }
  return [...byWeek.values()]
    .sort((a, b) => (a.weekStart < b.weekStart ? -1 : 1))
    .map(({ handles, ...w }) => ({ ...w, handleCount: handles.size, viewsPerReel: perReel(w.reelViews, w.reels) }));
}

/**
 * Weeks to score, comparing like with like. The scored handles are those with numbers in the latest
 * week that also have a row in the previous stored week; `new` names handles only in the latest week
 * (scored from next week), `missing` names handles seen in the rows but absent from the latest week.
 * Every week is summed over only the scored handles, and a week where any of them has no row is left
 * out, so a missing upload or an added account never looks like a drop or a jump. With one handle's
 * rows nothing is dropped. No scored handle means nothing to score.
 */
export function comparableWeeks(rows) {
  if (!rows.length) return { weeks: [], coverage: { handles: [], missing: [], new: [] } };
  const stored = [...new Set(rows.map((r) => r.weekStart))].sort();
  const latest = stored.at(-1);
  const previous = stored.length >= 2 ? stored.at(-2) : null;
  const inWeek = (week) => new Set(rows.filter((r) => r.weekStart === week).map((r) => r.handle));
  const current = inWeek(latest);
  const before = previous ? inWeek(previous) : null;
  const isNew = (h) => before !== null && !before.has(h);
  const handles = [...current].filter((h) => !isNew(h)).sort();
  const seen = [...new Set(rows.map((r) => r.handle))].sort();
  const weeks = aggregateWeeks(rows.filter((r) => handles.includes(r.handle))).filter((w) => w.handleCount === handles.length);
  return {
    weeks,
    coverage: { handles, missing: seen.filter((h) => !current.has(h)), new: [...current].filter(isNew).sort() },
  };
}

const round1 = (n) => Math.round(n * 10) / 10;

/**
 * Scores one number. With a target: on_track at or above it, slipping from 80% of it, else
 * off_track. Without one: against the 4-week average, on_track at or above it, slipping from
 * 90% of it, else off_track. Nothing to compare (no value, or no baseline) is no_data.
 */
export function scoreMetric({ value, target, avg4 }) {
  if (value === null || value === undefined) return { status: 'no_data', reason: 'No reels this week' };
  if (target !== null && target !== undefined) {
    if (value >= target) return { status: 'on_track', reason: `${value} against a goal of ${target}` };
    if (value >= target * 0.8) return { status: 'slipping', reason: `${value} is within 80% of the goal of ${target}` };
    return { status: 'off_track', reason: `${value} is below 80% of the goal of ${target}` };
  }
  if (avg4 === null || avg4 === undefined) return { status: 'no_data', reason: NOT_ENOUGH };
  const avg = `the 4-week average of ${round1(avg4)}`;
  if (value >= avg4) return { status: 'on_track', reason: `${value} is at or above ${avg}` };
  if (value >= avg4 * 0.9) return { status: 'slipping', reason: `${value} is within 90% of ${avg}` };
  return { status: 'off_track', reason: `${value} is below 90% of ${avg}` };
}

const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

/**
 * The scorecard for the latest stored week (`weeks` from aggregateWeeks) against `targets`
 * (settings.marketingTargets). The previous week is the stored week before the latest, which is
 * not always 7 days earlier. avg4 is the mean of up to four stored weeks before the latest.
 */
export function buildScorecard(weeks, targets = {}) {
  const latest = weeks.at(-1);
  const prev = weeks.length >= 2 ? weeks.at(-2) : null;
  const gap = prev && addDaysYmd(prev.weekStart, 7) !== latest.weekStart;
  return SCORECARD_METRICS.map(({ metric, label, targeted }) => {
    const target = targeted ? (targets?.[metric] ?? null) : null;
    if (weeks.length < 2) {
      return { metric, label, value: latest?.[metric] ?? null, previous: null, avg4: null, target, status: 'no_data', reason: NOT_ENOUGH };
    }
    const value = latest[metric];
    const baseline = weeks.slice(-5, -1).map((w) => w[metric]).filter((v) => v !== null);
    const avg4 = baseline.length ? round1(mean(baseline)) : null;
    const scored = scoreMetric({ value, target, avg4 });
    const vs = gap && scored.status !== 'no_data' ? ` (previous upload was ${prev.weekStart})` : '';
    return { metric, label, value, previous: prev[metric], avg4, target, status: scored.status, reason: `${scored.reason}${vs}` };
  });
}

/** "N of M goals met": every scored metric except total followers counts; on_track is met. */
export function verdictOf(scorecard) {
  const scored = scorecard.filter((m) => m.metric !== 'totalFollowers' && m.status !== 'no_data');
  const total = scored.length;
  const met = scored.filter((m) => m.status === 'on_track').length;
  if (total === 0) return { met, total, text: NOT_ENOUGH };
  const state = met * 2 < total ? 'needs attention' : 'is on track';
  return { met, total, text: `Marketing ${state}: ${met} of ${total} goals met this week` };
}

/** The weekly trend lines, oldest first. */
export const trendOf = (weeks) =>
  weeks.map(({ weekStart, totalFollowers, followersGained, viewsPerReel, leads, posts, reels, handleCount }) => ({
    weekStart, totalFollowers, followersGained, viewsPerReel, leads, posts, reels, handleCount,
  }));

/**
 * Worth check rows: what the team reported as leads against the Instagram enquiries and orders the
 * business recorded. `byDate` is `[{ date, enquiries, orders }]` (IST days).
 */
export function worthOf(weeks, byDate, leadsByWeek = null) {
  return weeks.map((w) => {
    const end = addDaysYmd(w.weekStart, 6);
    const days = byDate.filter((d) => d.date >= w.weekStart && d.date <= end);
    return {
      weekStart: w.weekStart,
      leadsReported: leadsByWeek ? (leadsByWeek.get(w.weekStart) ?? 0) : null,
      enquiries: days.reduce((n, d) => n + d.enquiries, 0),
      orders: days.reduce((n, d) => n + d.orders, 0),
    };
  });
}
