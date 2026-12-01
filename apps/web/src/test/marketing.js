import { http, HttpResponse } from 'msw';
import { server } from './server.js';

const account = (platform, handle) => ({ id: `${platform}|${handle}`, platform, handle, label: `${platform} · ${handle}` });
const IG = ['Instagram|@vastrasanskara', 'Instagram|@vs_bridal'];

const item = (metric, label, value, previous, avg4, target, status, reason) => ({ metric, label, value, previous, avg4, target, status, reason });

/** GET /v1/marketing/summary as the API answers it for two weeks of two accounts (a third, on Facebook, has older weeks). */
export function marketingSummary(fields = {}) {
  return {
    accounts: [account('Facebook', '@vastrasanskara'), account('Instagram', '@vastrasanskara'), account('Instagram', '@vs_bridal')],
    latestWeek: '2026-11-23',
    coverage: { accounts: ['Instagram · @vastrasanskara', 'Instagram · @vs_bridal'], missing: [], new: [] },
    scorecard: [
      item('posts', 'Posts published', 6, 3, 3, 6, 'on_track', '6 against a goal of 6'),
      item('reels', 'Reels published', 3, 4, 4, 4, 'slipping', '3 is within 80% of the goal of 4'),
      item('followersGained', 'Followers gained', 60, 40, 40, null, 'on_track', '60 is at or above the 4-week average of 40'),
      item('viewsPerReel', 'Views per reel', 900, 2000, 2000, null, 'off_track', '900 is below 90% of the 4-week average of 2000'),
      item('leads', 'Leads generated', 7, 5, 5, 5, 'on_track', '7 against a goal of 5'),
      item('totalFollowers', 'Total followers', 2060, 2000, 2000, null, 'on_track', '2060 is at or above the 4-week average of 2000'),
    ],
    verdict: { met: 3, total: 5, text: 'Marketing is mostly on track: 3 of 5 goals met' },
    worth: {
      scope: 'instagram',
      weeks: [
        { weekStart: '2026-11-16', leadsReported: 5, enquiries: 2, orders: 0 },
        { weekStart: '2026-11-23', leadsReported: 7, enquiries: 3, orders: 1 },
      ],
    },
    trend: [
      { weekStart: '2026-11-16', totalFollowers: 2000, followersGained: 40, viewsPerReel: 2000, leads: 5, posts: 3, reels: 4, accountCount: 2, accounts: IG },
      { weekStart: '2026-11-23', totalFollowers: 2060, followersGained: 60, viewsPerReel: 900, leads: 7, posts: 6, reels: 3, accountCount: 2, accounts: IG },
    ],
    ...fields,
  };
}

/** The summary of a branch with no weeks uploaded. */
export const emptyMarketing = () =>
  marketingSummary({
    accounts: [],
    latestWeek: null,
    coverage: { accounts: [], missing: [], new: [] },
    scorecard: marketingSummary().scorecard.map((m) => ({ ...m, value: null, previous: null, avg4: null, target: null, status: 'no_data', reason: 'Not enough weeks yet' })),
    verdict: { met: 0, total: 0, text: 'Not enough weeks yet' },
    worth: { scope: 'instagram', weeks: [] },
    trend: [],
  });

/**
 * MSW handlers for the marketing page and upload. `summary(account)` answers the summary;
 * `preview` answers the preview. Answers what it saw: { summaries, uploads, previews, saves, downloads }.
 */
export function marketingServer({ summary = () => marketingSummary(), preview } = {}) {
  const seen = { summaries: [], uploads: [], previews: [], saves: [], downloads: 0 };
  const previewBody = preview ?? {
    rows: [
      { rowNo: 2, status: 'ready', data: { weekStart: '2026-11-30', platform: 'Instagram', handle: '@vastrasanskara' }, errors: [] },
      { rowNo: 3, status: 'replace', data: { weekStart: '2026-11-23', platform: 'Instagram', handle: '@vs_bridal' }, errors: [] },
      { rowNo: 4, status: 'error', data: null, errors: [{ column: 'Total followers', message: 'Write a whole number, 0 or more.' }] },
    ],
    counts: { ready: 1, replace: 1, error: 1 },
  };
  server.use(
    http.get('/v1/marketing/summary', ({ request }) => {
      const account = new URL(request.url).searchParams.get('account');
      seen.summaries.push(account);
      return HttpResponse.json(summary(account));
    }),
    http.get('/v1/marketing/template.xlsx', () => {
      seen.downloads += 1;
      return new HttpResponse(new Uint8Array([80, 75, 3, 4]), {
        headers: { 'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment; filename="Marketing weekly template.xlsx"' },
      });
    }),
    http.post('/v1/files/upload-url', async ({ request }) => {
      const body = await request.json();
      seen.uploads.push(body);
      return HttpResponse.json({ key: 'b1/marketing_sheet/2026/abc.xlsx', url: 'https://storage.test/put', headers: { 'Content-Type': body.contentType } });
    }),
    http.put('https://storage.test/put', () => new HttpResponse(null, { status: 200 })),
    http.post('/v1/marketing/uploads/preview', async ({ request }) => {
      seen.previews.push(await request.json());
      return HttpResponse.json(previewBody);
    }),
    http.post('/v1/marketing/uploads', async ({ request }) => {
      seen.saves.push({ body: await request.json(), key: request.headers.get('Idempotency-Key') });
      return HttpResponse.json({ counts: previewBody.counts });
    }),
  );
  return seen;
}
