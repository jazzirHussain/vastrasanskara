import { test, expect } from 'vitest';
import { useTestDb } from './helpers/db.js';
import { buildTestApp, loginAs, fetchLike } from './helpers/app.js';
import { xlsx, readXlsx, XLSX_TYPE } from './helpers/imports.js';
import { MarketingWeek } from '../src/modules/marketing/model.js';

useTestDb();
const app = buildTestApp();
let keys = 0;

const HEADERS = ['Week starting', 'Platform', 'Handle', 'Posts published', 'Reels published', 'Stories published', 'Followers gained', 'Total followers', 'Reel views', 'Reach', 'Interactions', 'Leads generated', 'Notes'];
const row = (o = {}) => {
  const r = { week: '2026-11-30', platform: 'Instagram', handle: '@VastraSanskara', posts: 4, reels: 2, stories: 10, gained: 35, total: 5200, views: 8400, reach: 12000, inter: 640, leads: 6, notes: 'ok', ...o };
  return [r.week, r.platform, r.handle, r.posts, r.reels, r.stories, r.gained, r.total, r.views, r.reach, r.inter, r.leads, r.notes];
};
const sheet = (...rows) => xlsx([HEADERS, ...rows]);
async function putFile(who, buffer, purpose = 'marketing_sheet') {
  const r = await who.agent.post('/v1/files/upload-url').send({ purpose, contentType: XLSX_TYPE, size: buffer.length });
  if (r.status !== 200) return r;
  const put = await fetchLike(app, 'PUT', r.body.url, buffer, r.body.headers);
  expect(put.status).toBe(200);
  return r.body.key;
}
const send = async (who, path, buffer, key) => {
  const fileKey = await putFile(who, buffer);
  let req = who.agent.post(path).send({ fileKey, fileName: 'week.xlsx' });
  if (key) req = req.set('Idempotency-Key', key);
  return req;
};
const preview = (who, buffer) => send(who, '/v1/marketing/uploads/preview', buffer);
const save = (who, buffer, key = `mk${++keys}`) => send(who, '/v1/marketing/uploads', buffer, key);

const template = (who) =>
  who.agent.get('/v1/marketing/template.xlsx').buffer(true).parse((res, done) => {
    const c = [];
    res.on('data', (d) => c.push(d));
    res.on('end', () => done(null, Buffer.concat(c)));
  });

test('the Weekly sheet has only the headings; the example row is on "How to fill"', async () => {
  const ops = await loginAs(app, { roles: ['operations'] });
  const r = await template(ops);
  expect(r.status).toBe(200);
  const [weekly, help] = await readXlsx(r.body);
  expect(weekly.name).toBe('Weekly');
  expect(weekly.rows).toEqual([HEADERS]);
  expect(help.name).toBe('How to fill');
  const flat = help.rows.map((x) => x.join(' '));
  expect(flat.some((line) => line.includes('EXAMPLE'))).toBe(true);
});

test('the untouched template uploads with nothing to save and no errors', async () => {
  const ops = await loginAs(app, { roles: ['operations'] });
  const buf = (await template(ops)).body;
  const p = await preview(ops, buf);
  expect(p.status, JSON.stringify(p.body)).toBe(200);
  expect(p.body).toEqual({ rows: [], counts: { ready: 0, replace: 0, error: 0 } });
  const s = await save(ops, buf);
  expect(s.status, JSON.stringify(s.body)).toBe(200);
  expect(await MarketingWeek.countDocuments()).toBe(0);
});

test('a row copied from the example (notes start EXAMPLE) is skipped', async () => {
  const ops = await loginAs(app, { roles: ['operations'] });
  const r = await preview(ops, await sheet(row({ notes: 'EXAMPLE: Bridal reel did well' }), row({ handle: '@b' })));
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  expect(r.body.rows.map((x) => [x.rowNo, x.status])).toEqual([[3, 'ready']]);
  expect(r.body.counts).toEqual({ ready: 1, replace: 0, error: 0 });
});

test('a handle with or without @ is one account; a spaced handle errors its row', async () => {
  const ops = await loginAs(app, { roles: ['operations'] });
  const r = await preview(ops, await sheet(row({ handle: 'VastraSanskara' }), row({ handle: '@vastrasanskara' }), row({ handle: 'vastra sanskara' })));
  expect(r.body.rows[0]).toMatchObject({ status: 'ready', data: { handle: '@vastrasanskara' } });
  expect(r.body.rows[1].status).toBe('error');
  expect(r.body.rows[2].errors.map((e) => e.column)).toEqual(['Handle']);
});

test('one handle on Instagram and Facebook in the same week are two accounts, both saved', async () => {
  const ops = await loginAs(app, { roles: ['operations'] });
  const buf = await sheet(row(), row({ platform: 'Facebook', leads: 2 }));
  const p = await preview(ops, buf);
  expect(p.body.rows.map((x) => x.status)).toEqual(['ready', 'ready']);
  const s = await save(ops, buf);
  expect(s.body.counts).toEqual({ ready: 2, replace: 0, error: 0 });
  const docs = await MarketingWeek.find({ handle: '@vastrasanskara' }).sort({ platform: 1 }).lean();
  expect(docs.map((d) => [d.platform, d.leads])).toEqual([['Facebook', 2], ['Instagram', 6]]);
  const again = await preview(ops, await sheet(row({ platform: 'Facebook' })));
  expect(again.body.rows[0].status).toBe('replace');
});

test('the file name recorded is the one the browser sent', async () => {
  const ops = await loginAs(app, { roles: ['operations'] });
  const fileKey = await putFile(ops, await sheet(row()));
  const r = await ops.agent.post('/v1/marketing/uploads').set('Idempotency-Key', 'fn1').send({ fileKey });
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  expect((await MarketingWeek.findOne().lean()).upload.fileName).toBe('');
});

test('a designer cannot use marketing; operations and admin can', async () => {
  const designer = await loginAs(app, { roles: ['designer'] });
  const admin = await loginAs(app, { roles: ['admin'] });
  const buf = await sheet(row());
  expect((await designer.agent.get('/v1/marketing/template.xlsx')).status).toBe(403);
  const denied = await designer.agent.post('/v1/files/upload-url').send({ purpose: 'marketing_sheet', contentType: XLSX_TYPE, size: buf.length });
  expect(denied.status).toBe(403);
  const body = { fileKey: `${designer.user.branchId}/marketing_sheet/x.xlsx`, fileName: 'w.xlsx' };
  expect((await designer.agent.post('/v1/marketing/uploads/preview').send(body)).status).toBe(403);
  expect((await designer.agent.post('/v1/marketing/uploads').set('Idempotency-Key', 'k1').send(body)).status).toBe(403);
  expect((await preview(admin, buf)).status).toBe(200);
});

test('any date moves to its Monday and the handle is lower-cased', async () => {
  const ops = await loginAs(app, { roles: ['operations'] });
  const r = await preview(ops, await sheet(row({ week: '2026-12-03' })));
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  expect(r.body.rows[0]).toMatchObject({ rowNo: 2, status: 'ready', data: { weekStart: '2026-11-30', handle: '@vastrasanskara', platform: 'Instagram', stories: 10 } });
  expect(r.body.counts).toEqual({ ready: 1, replace: 0, error: 0 });
});

test('bad cells error only their row and name the column', async () => {
  const ops = await loginAs(app, { roles: ['operations'] });
  const r = await preview(ops, await sheet(
    row({ posts: 'many' }),
    row({ handle: '@a', reels: -1 }),
    row({ handle: '' }),
    row({ handle: '@b', platform: 'MySpace' }),
    row({ handle: '@c' }),
  ));
  expect(r.status).toBe(200);
  const errs = r.body.rows.map((x) => x.errors?.map((e) => e.column));
  expect(errs[0]).toEqual(['Posts published']);
  expect(errs[1]).toEqual(['Reels published']);
  expect(errs[2]).toEqual(['Handle']);
  expect(errs[3]).toEqual(['Platform']);
  expect(r.body.rows[4].status).toBe('ready');
  expect(r.body.counts).toEqual({ ready: 1, replace: 0, error: 4 });
});

test('a duplicate platform, handle and week in one file errors the second row', async () => {
  const ops = await loginAs(app, { roles: ['operations'] });
  const r = await preview(ops, await sheet(row(), row({ week: '2026-12-02' })));
  expect(r.body.rows.map((x) => x.status)).toEqual(['ready', 'error']);
  expect(r.body.rows[1].errors[0]).toEqual({ column: 'Handle', message: 'This platform, handle and week appear earlier in the file.' });
});

test('save writes ready and replace rows, skips errors, and replaces a stored week', async () => {
  const ops = await loginAs(app, { roles: ['operations'] });
  let r = await save(ops, await sheet(row({ leads: 6 }), row({ handle: '@x', posts: 'no' })));
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  expect(r.body.counts).toEqual({ ready: 1, replace: 0, error: 1 });
  expect(await MarketingWeek.countDocuments()).toBe(1);

  const buf = await sheet(row({ leads: 9 }), row({ handle: '@new' }));
  r = await preview(ops, buf);
  expect(r.body.rows.map((x) => x.status)).toEqual(['replace', 'ready']);
  r = await save(ops, buf);
  expect(r.body.counts).toEqual({ ready: 1, replace: 1, error: 0 });
  const docs = await MarketingWeek.find({ handle: '@vastrasanskara' });
  expect(docs).toHaveLength(1);
  expect(docs[0]).toMatchObject({ leads: 9, weekStart: '2026-11-30', upload: { fileName: 'week.xlsx' } });
  expect(docs[0].upload.by).toEqual(ops.user._id);
});

test('save needs an Idempotency-Key', async () => {
  const ops = await loginAs(app, { roles: ['operations'] });
  const r = await send(ops, '/v1/marketing/uploads', await sheet(row()));
  expect(r.status).toBe(400);
});

test('a key from another branch or purpose is refused', async () => {
  const ops = await loginAs(app, { roles: ['operations'] });
  const admin = await loginAs(app, { roles: ['admin'] });
  const buf = await sheet(row());
  const importKey = await putFile(admin, buf, 'import_file');
  for (const fileKey of [importKey, `${new (await import('mongoose')).default.Types.ObjectId()}/marketing_sheet/x.xlsx`]) {
    const r = await ops.agent.post('/v1/marketing/uploads/preview').send({ fileKey });
    expect(r.status).toBe(400);
    expect(r.body.error.details).toEqual([expect.objectContaining({ path: 'fileKey', message: 'Upload the file first' })]);
  }
  const ghost = await ops.agent.post('/v1/marketing/uploads/preview').send({ fileKey: `${ops.user.branchId}/marketing_sheet/none.xlsx` });
  expect(ghost.status).toBe(400);
});

test('a wrong heading or unreadable file is refused', async () => {
  const ops = await loginAs(app, { roles: ['operations'] });
  const bad = await xlsx([['Week starting', 'Platform'], ['2026-11-30', 'Instagram']]);
  const r = await preview(ops, bad);
  expect(r.status).toBe(422);
  const junk = await preview(ops, Buffer.from([0, 1, 2, 3]));
  expect(junk.status).toBe(422);
});
