import { test, expect, vi, afterEach } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { asDesigner } from '../../test/server.js';
import { asOwner } from '../../test/billing.js';
import { renderApp } from '../../test/setup.js';
import { emptyMarketing, marketingServer, marketingSummary } from '../../test/marketing.js';
import { saver } from '../../lib/download.js';

afterEach(() => vi.restoreAllMocks());

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const file = (name = 'week.xlsx') => new File([new Uint8Array(2048)], name, { type: XLSX });

test('the page leads with the verdict and one card per number with its status', async () => {
  asOwner();
  marketingServer();
  renderApp('/marketing');
  const verdict = await screen.findByRole('region', { name: 'Verdict' });
  expect(within(verdict).getByText('Marketing is mostly on track: 3 of 5 goals met')).toBeInTheDocument();
  expect(verdict).toHaveAttribute('data-tone', 'slipping');

  const cards = screen.getAllByRole('article');
  expect(cards.map((c) => c.getAttribute('aria-label'))).toEqual(['Posts published', 'Reels published', 'Followers gained', 'Views per reel', 'Leads generated', 'Total followers']);
  const reels = screen.getByRole('article', { name: 'Reels published' });
  expect(within(reels).getByText('Slipping')).toBeInTheDocument();
  expect(within(reels).getByText('3 is within 80% of the goal of 4')).toBeInTheDocument();
  expect(within(reels).getByText('Goal 4')).toBeInTheDocument();
  expect(within(reels).getByText('Down 1 on last week')).toBeInTheDocument();
  expect(reels).toHaveAttribute('data-status', 'slipping');
  expect(reels.style.borderLeftColor).toBe('var(--vs-bronze)');
  const posts = screen.getByRole('article', { name: 'Posts published' });
  expect(within(posts).getByText('On track')).toBeInTheDocument();
  expect(within(posts).getByText('Up 3 on last week')).toBeInTheDocument();
  expect(posts.style.borderLeftColor).toBe('var(--vs-sage)');
  const views = screen.getByRole('article', { name: 'Views per reel' });
  expect(within(views).getByText('Off track')).toBeInTheDocument();
  expect(views.style.borderLeftColor).toBe('var(--vs-kumkum)');
  expect(within(views).queryByText(/^Goal/)).toBeNull();
});

test('accounts are listed by platform and handle; choosing one asks for its numbers', async () => {
  asOwner();
  const seen = marketingServer();
  renderApp('/marketing');
  await screen.findByRole('region', { name: 'Verdict' });
  const picker = screen.getByLabelText('Account');
  expect(within(picker).getAllByRole('option').map((o) => o.textContent)).toEqual([
    'All accounts',
    'Facebook · @vastrasanskara',
    'Instagram · @vastrasanskara',
    'Instagram · @vs_bridal',
  ]);
  await userEvent.selectOptions(picker, 'Facebook · @vastrasanskara');
  await expect.poll(() => seen.summaries.at(-1)).toBe('Facebook|@vastrasanskara');
  expect(seen.summaries).toEqual([null, 'Facebook|@vastrasanskara']);
});

test('the worth check compares reported leads with enquiries and orders', async () => {
  asOwner();
  marketingServer();
  renderApp('/marketing');
  const worth = await screen.findByRole('region', { name: 'Worth check' });
  expect(within(worth).getByText('12 leads reported → 5 Instagram enquiries → 1 order')).toBeInTheDocument();
  const rows = within(worth).getAllByRole('row');
  expect(rows[2]).toHaveTextContent('23 Nov' + '7' + '3' + '1');
});

test('an account not on Instagram says its leads cannot be matched', async () => {
  asOwner();
  marketingServer({ summary: () => marketingSummary({ worth: { scope: 'not_instagram', weeks: [{ weekStart: '2026-11-23', leadsReported: null, enquiries: 3, orders: 1 }] } }) });
  renderApp('/marketing');
  const worth = await screen.findByRole('region', { name: 'Worth check' });
  expect(within(worth).getByText(/is not an Instagram account/)).toBeInTheDocument();
});

test('the trends can be read as a table of weeks', async () => {
  asOwner();
  marketingServer();
  renderApp('/marketing');
  const trends = await screen.findByRole('region', { name: 'Trends' });
  expect(within(trends).getByRole('img', { name: 'Total followers, last 12 weeks' })).toBeInTheDocument();
  await userEvent.click(within(trends).getByRole('button', { name: 'Show as table' }));
  const table = within(trends).getByRole('table', { name: 'Weekly numbers' });
  const rows = within(table).getAllByRole('row');
  expect(rows).toHaveLength(3);
  expect(rows[1]).toHaveTextContent('16 Nov');
  expect(rows[2]).toHaveTextContent('2,060');
});

test('with no weeks yet the page explains the weekly routine', async () => {
  asOwner();
  marketingServer({ summary: () => emptyMarketing() });
  renderApp('/marketing');
  expect(await screen.findByText('No weeks uploaded yet')).toBeInTheDocument();
  expect(screen.getByText(/Every Monday/)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Upload a week' })).toHaveAttribute('href', '/marketing/upload');
});

test('uploading a week: template, preview with errors, save with an Idempotency-Key', async () => {
  asOwner();
  const seen = marketingServer();
  const saved = [];
  vi.spyOn(saver, 'save').mockImplementation((blob, name) => saved.push(name));
  renderApp('/marketing/upload');
  await userEvent.click(await screen.findByRole('button', { name: 'Download template' }));
  await expect.poll(() => saved).toEqual(['Marketing weekly template.xlsx']);

  const input = screen.getByLabelText('Weekly sheet file');
  expect(input).toHaveAttribute('tabindex', '-1');
  expect(screen.getAllByRole('button', { name: 'Choose filled sheet' })).toHaveLength(1);
  await userEvent.upload(input, file());
  await expect.poll(() => seen.previews.length).toBe(1);
  expect(seen.uploads[0]).toMatchObject({ purpose: 'marketing_sheet', contentType: XLSX, size: 2048 });
  expect(seen.previews[0]).toEqual({ fileKey: 'b1/marketing_sheet/2026/abc.xlsx', fileName: 'week.xlsx' });

  const list = await screen.findByRole('list', { name: 'Rows' });
  expect(within(list).getByText('Row 2 · Instagram · @vastrasanskara · week of 30 Nov — Ready')).toBeInTheDocument();
  expect(within(list).getByText('Row 3 · Instagram · @vs_bridal · week of 23 Nov — Will replace the stored numbers')).toBeInTheDocument();
  expect(within(list).getByText('Row 4 — Total followers: Write a whole number, 0 or more.')).toBeInTheDocument();
  expect(screen.getByText('1 ready · 1 will replace · 1 needs fixing')).toBeInTheDocument();

  await userEvent.click(screen.getByRole('button', { name: 'Save week' }));
  await expect.poll(() => seen.saves.length).toBe(1);
  expect(seen.saves[0].body).toEqual({ fileKey: 'b1/marketing_sheet/2026/abc.xlsx', fileName: 'week.xlsx' });
  expect(seen.saves[0].key).toMatch(/^[0-9a-f-]{36}$/);
  expect(await screen.findByText('Saved: 1 new, 1 replaced. 1 row needing fixing was left out.')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'See Marketing' })).toHaveAttribute('href', '/marketing');
});

test('the page offers the upload to those who may upload', async () => {
  asOwner();
  marketingServer();
  renderApp('/marketing');
  expect(await screen.findByRole('link', { name: 'Upload a week' })).toHaveAttribute('href', '/marketing/upload');
});

test('designers have no Marketing menu', async () => {
  asDesigner();
  renderApp('/');
  await screen.findByRole('navigation', { name: 'Main' });
  expect(screen.queryByRole('link', { name: 'Marketing' })).toBeNull();
});

test('reasons read with grouped figures and a missing or new account is flagged on the trends', async () => {
  asOwner();
  marketingServer({ summary: () => marketingSummary({ coverage: { accounts: ['Instagram · @vastrasanskara'], missing: ['Instagram · @vs_bridal'], new: ['YouTube · @vs_yt'] } }) });
  renderApp('/marketing');
  const views = await screen.findByRole('article', { name: 'Views per reel' });
  expect(within(views).getByText('900 is below 90% of the 4-week average of 2,000')).toBeInTheDocument();
  const trends = screen.getByRole('region', { name: 'Trends' });
  expect(within(trends).getByText(/Instagram · @vs_bridal sent no numbers for the latest week and YouTube · @vs_yt is new. 23 Nov is left out of the charts/)).toBeInTheDocument();
});

test.each([
  [{ met: 5, total: 5 }, 'On track', 'on_track'],
  [{ met: 3, total: 5 }, 'Mostly on track', 'slipping'],
  [{ met: 2, total: 5 }, 'Needs attention', 'off_track'],
])('the verdict label matches its headline (%o)', async (counts, words, tone) => {
  asOwner();
  marketingServer({ summary: () => marketingSummary({ verdict: { ...counts, text: `Marketing: ${counts.met} of ${counts.total} goals met this week` } }) });
  renderApp('/marketing');
  const verdict = await screen.findByRole('region', { name: 'Verdict' });
  expect(within(verdict).getByText(words)).toBeInTheDocument();
  expect(verdict).toHaveAttribute('data-tone', tone);
});

test('a week whose set of accounts changed is left out of the charts but kept in the table', async () => {
  asOwner();
  const trend = marketingSummary().trend;
  trend[1] = { ...trend[1], totalFollowers: 1200, accountCount: 1, accounts: ['Instagram|@vastrasanskara'] };
  marketingServer({ summary: () => marketingSummary({ trend }) });
  renderApp('/marketing');
  const trends = await screen.findByRole('region', { name: 'Trends' });
  const chart = within(trends).getByRole('group', { name: 'Total followers' });
  expect(within(chart).getByRole('button', { name: '23 Nov: not comparable (accounts changed)' })).toBeInTheDocument();
  expect(within(chart).getByRole('button', { name: '16 Nov: 2,000' })).toBeInTheDocument();
  expect(within(trends).getByText(/23 Nov is left out of the charts/)).toBeInTheDocument();
  await userEvent.click(within(trends).getByRole('button', { name: 'Show as table' }));
  expect(within(trends).getAllByRole('row')[2]).toHaveTextContent('1,200');
});

test('a week where one account left and another joined (same count) is still left out of the charts', async () => {
  asOwner();
  const trend = marketingSummary().trend;
  trend[1] = { ...trend[1], accounts: ['Facebook|@vastrasanskara', 'Instagram|@vastrasanskara'] };
  marketingServer({ summary: () => marketingSummary({ trend }) });
  renderApp('/marketing');
  const trends = await screen.findByRole('region', { name: 'Trends' });
  const chart = within(trends).getByRole('group', { name: 'Leads' });
  expect(within(chart).getByRole('button', { name: '23 Nov: not comparable (accounts changed)' })).toBeInTheDocument();
});

test('week labels carry the year when the weeks cross into a new year', async () => {
  asOwner();
  const [a, b] = marketingSummary().trend;
  marketingServer({
    summary: () =>
      marketingSummary({
        trend: [{ ...a, weekStart: '2026-12-28' }, { ...b, weekStart: '2027-01-04' }],
        worth: { scope: 'instagram', weeks: [{ weekStart: '2026-12-28', leadsReported: 5, enquiries: 2, orders: 0 }, { weekStart: '2027-01-04', leadsReported: 7, enquiries: 3, orders: 1 }] },
      }),
  });
  renderApp('/marketing');
  const worth = await screen.findByRole('region', { name: 'Worth check' });
  expect(within(worth).getByText('28 Dec 2026')).toBeInTheDocument();
  const trends = screen.getByRole('region', { name: 'Trends' });
  await userEvent.click(within(trends).getByRole('button', { name: 'Show as table' }));
  expect(within(trends).getByText('4 Jan 2027')).toBeInTheDocument();
});

test('a single account judged on trend says goals are for all accounts together', async () => {
  asOwner();
  marketingServer({ summary: () => marketingSummary({ scoring: 'trend_only' }) });
  renderApp('/marketing');
  const verdict = await screen.findByRole('region', { name: 'Verdict' });
  expect(within(verdict).getByText('Goals are for all accounts together, so this account is judged against its own 4-week average.')).toBeInTheDocument();
});

test('with goals scoring there is no trend-only line, and an unscored verdict is neutral', async () => {
  asOwner();
  marketingServer({ summary: () => marketingSummary({ scoring: 'goals', verdict: { met: 0, total: 0, text: 'Not enough numbers yet to judge this week' } }) });
  renderApp('/marketing');
  const verdict = await screen.findByRole('region', { name: 'Verdict' });
  expect(within(verdict).queryByText(/Goals are for all accounts together/)).not.toBeInTheDocument();
  expect(within(verdict).queryByText('Needs attention')).not.toBeInTheDocument();
  expect(verdict).toHaveAttribute('data-tone', 'no_data');
});
