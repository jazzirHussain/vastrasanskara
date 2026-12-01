import { clock } from '../../clock.js';
import { MarketingWeek } from './model.js';
import { readMarketingFile } from './sheet.js';

const keyOf = (d) => `${d.handle}|${d.weekStart}`;

/**
 * Checks a file: each row is `ready`, `replace` (that handle and week is already stored) or
 * `error` (bad cell, or the same handle and week earlier in the file).
 */
export async function previewUpload(branchId, buffer) {
  const parsed = await readMarketingFile(buffer);
  const wanted = parsed.filter((r) => r.data);
  const existing = wanted.length
    ? await MarketingWeek.find({ branchId, handle: { $in: [...new Set(wanted.map((r) => r.data.handle))] }, weekStart: { $in: [...new Set(wanted.map((r) => r.data.weekStart))] } }, { handle: 1, weekStart: 1 }).lean()
    : [];
  const stored = new Set(existing.map(keyOf));
  const seen = new Set();
  const rows = parsed.map((r) => {
    if (!r.data) return { rowNo: r.rowNo, status: 'error', data: null, errors: r.errors };
    const k = keyOf(r.data);
    if (seen.has(k)) {
      return { rowNo: r.rowNo, status: 'error', data: null, errors: [{ column: 'Handle', message: 'This handle and week appear earlier in the file.' }] };
    }
    seen.add(k);
    return { rowNo: r.rowNo, status: stored.has(k) ? 'replace' : 'ready', data: r.data };
  });
  const counts = { ready: 0, replace: 0, error: 0 };
  for (const r of rows) counts[r.status] += 1;
  return { rows, counts };
}

/** Saves the ready and replace rows of a file; error rows are skipped. */
export async function saveUpload(branchId, buffer, fileName, actor) {
  const result = await previewUpload(branchId, buffer);
  const at = clock.now();
  const ops = result.rows
    .filter((r) => r.status !== 'error')
    .map((r) => ({
      updateOne: {
        filter: { branchId, handle: r.data.handle, weekStart: r.data.weekStart },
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
