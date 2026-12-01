import { Readable } from 'node:stream';
import { AppError, validationError } from '../../core/errors.js';
import { clock } from '../../clock.js';
import { MarketingWeek } from './model.js';
import { addDaysYmd } from '@vs/shared';
import { enquiriesBySourcePerDay } from '../enquiries/service.js';
import { readSettings } from '../settings/service.js';
import { aggregateWeeks, buildScorecard, comparableWeeks, trendOf, verdictOf, worthOf } from './analytics.js';
import { readMarketingFile } from './sheet.js';

const FILE_PREFIX = 'marketing_sheet';

/** The branch's stored `marketing_sheet` file: its bytes, and the name the browser sent to record. */
async function storedFile(branchId, { fileKey, fileName }, storage) {
  if (!fileKey.startsWith(`${branchId}/${FILE_PREFIX}/`)) {
    throw validationError([{ path: 'fileKey', message: 'Upload the file first' }]);
  }
  const head = await storage.headObject(fileKey);
  if (!head) throw new AppError(400, 'ATTACHMENT_NOT_UPLOADED', 'The file has not finished uploading. Try again.');
  const body = await storage.getObject(fileKey);
  let buffer = body;
  if (!Buffer.isBuffer(body)) {
    const chunks = [];
    for await (const chunk of Readable.from(body)) chunks.push(Buffer.from(chunk));
    buffer = Buffer.concat(chunks);
  }
  return { buffer, fileName: fileName ?? '' };
}

const keyOf = (d) => `${d.platform}|${d.handle}|${d.weekStart}`;

/**
 * Checks a file: each row is `ready`, `replace` (that platform, handle and week is already stored)
 * or `error` (bad cell, or the same platform, handle and week earlier in the file).
 */
export async function previewUpload(branchId, input, { storage }) {
  const { buffer } = await storedFile(branchId, input, storage);
  return checkRows(branchId, buffer);
}

async function checkRows(branchId, buffer) {
  const parsed = await readMarketingFile(buffer);
  const wanted = parsed.filter((r) => r.data);
  const existing = wanted.length
    ? await MarketingWeek.find({ branchId, handle: { $in: [...new Set(wanted.map((r) => r.data.handle))] }, weekStart: { $in: [...new Set(wanted.map((r) => r.data.weekStart))] } }, { platform: 1, handle: 1, weekStart: 1 }).lean()
    : [];
  const stored = new Set(existing.map(keyOf));
  const seen = new Set();
  const rows = parsed.map((r) => {
    if (!r.data) return { rowNo: r.rowNo, status: 'error', data: null, errors: r.errors };
    const k = keyOf(r.data);
    if (seen.has(k)) {
      return { rowNo: r.rowNo, status: 'error', data: null, errors: [{ column: 'Handle', message: 'This platform, handle and week appear earlier in the file.' }] };
    }
    seen.add(k);
    return { rowNo: r.rowNo, status: stored.has(k) ? 'replace' : 'ready', data: r.data };
  });
  const counts = { ready: 0, replace: 0, error: 0 };
  for (const r of rows) counts[r.status] += 1;
  return { rows, counts };
}

/** Saves the ready and replace rows of a file; error rows are skipped. */
export async function saveUpload(branchId, input, actor, { storage }) {
  const { buffer, fileName } = await storedFile(branchId, input, storage);
  const result = await checkRows(branchId, buffer);
  const at = clock.now();
  const ops = result.rows
    .filter((r) => r.status !== 'error')
    .map((r) => ({
      updateOne: {
        filter: { branchId, platform: r.data.platform, handle: r.data.handle, weekStart: r.data.weekStart },
        update: {
          $set: { ...r.data, upload: { by: actor.userId, at, fileName }, updatedBy: actor.userId },
          $setOnInsert: { branchId, createdBy: actor.userId },
        },
        upsert: true,
      },
    }));
  if (ops.length) await MarketingWeek.bulkWrite(ops, { ordered: true });
  return { counts: result.counts };
}

/**
 * The Marketing page's figures: scorecard for the latest stored week, goals verdict, worth check
 * against Instagram enquiries and orders, and the weekly trend. `handle` narrows to one account;
 * otherwise every account is summed. Read-only.
 */
export async function marketingSummary(branchId, { handle, weeks = 12 } = {}) {
  const handles = (await MarketingWeek.distinct('handle', { branchId })).sort();
  const filter = { branchId, ...(handle && { handle: handle.toLowerCase() }) };
  const newest = await MarketingWeek.findOne(filter, { weekStart: 1 }).sort({ weekStart: -1 }).lean();
  const targets = (await readSettings(branchId)).marketingTargets;
  if (!newest) {
    return { handles, latestWeek: null, coverage: { handles: [], missing: [], new: [] }, scorecard: buildScorecard([], targets), verdict: verdictOf([]), worth: { scope: 'instagram', weeks: [] }, trend: [] };
  }
  const since = addDaysYmd(newest.weekStart, -7 * (weeks - 1));
  const rows = await MarketingWeek.find({ ...filter, weekStart: { $gte: since } }).lean();
  const agg = aggregateWeeks(rows);
  const { weeks: scored, coverage } = comparableWeeks(rows);
  // Enquiries are Instagram's, so only Instagram leads are set beside them.
  const instagram = rows.filter((r) => r.platform === 'Instagram');
  const scope = handle && !instagram.length ? 'not_instagram' : 'instagram';
  const leadsByWeek = scope === 'instagram' ? new Map(aggregateWeeks(instagram).map((w) => [w.weekStart, w.leads])) : null;
  const byDate = await enquiriesBySourcePerDay(branchId, 'instagram', { from: agg[0].weekStart, to: addDaysYmd(agg.at(-1).weekStart, 6) });
  const scorecard = buildScorecard(scored, targets);
  const verdict = verdictOf(scorecard);
  if (coverage.missing.length) verdict.text += ` (no numbers yet for ${coverage.missing.join(', ')} this week)`;
  if (coverage.new.length) verdict.text += ` (new: ${coverage.new.join(', ')} \u2014 scored from next week)`;
  return { handles, latestWeek: agg.at(-1).weekStart, coverage, scorecard, verdict, worth: { scope, weeks: worthOf(agg, byDate, leadsByWeek) }, trend: trendOf(agg) };
}
