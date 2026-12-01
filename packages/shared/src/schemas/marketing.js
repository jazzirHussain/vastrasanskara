// The marketing team's weekly sheet: its columns, platforms and how one row is read.
import { z } from 'zod';
import { addDaysYmd } from '../fy.js';

export const MARKETING_PLATFORMS = Object.freeze(['Instagram', 'Facebook', 'YouTube', 'Pinterest', 'WhatsApp', 'Other']);

/** Columns in sheet order. `kind` is how the cell is read; `required` blank cells are errors. */
export const MARKETING_COLUMNS = Object.freeze([
  { key: 'weekStart', header: 'Week starting', kind: 'date', required: true, example: '2026-11-30', help: 'Any date in the week; it is moved back to its Monday.' },
  { key: 'platform', header: 'Platform', kind: 'platform', required: true, example: 'Instagram', help: `One of: ${MARKETING_PLATFORMS.join(', ')}.` },
  { key: 'handle', header: 'Handle', kind: 'handle', required: true, example: '@vastrasanskara', help: 'The account name, e.g. @vastrasanskara.' },
  { key: 'posts', header: 'Posts published', kind: 'count', required: true, example: 4, help: 'Whole number.' },
  { key: 'reels', header: 'Reels published', kind: 'count', required: true, example: 2, help: 'Whole number.' },
  { key: 'stories', header: 'Stories published', kind: 'count', required: false, example: 10, help: 'Whole number; optional.' },
  { key: 'followersGained', header: 'Followers gained', kind: 'count', required: true, example: 35, help: 'Net new followers this week.' },
  { key: 'totalFollowers', header: 'Total followers', kind: 'count', required: true, example: 5200, help: 'At the end of the week.' },
  { key: 'reelViews', header: 'Reel views', kind: 'count', required: true, example: 8400, help: 'Total views of the week\'s reels.' },
  { key: 'reach', header: 'Reach', kind: 'count', required: false, example: 12000, help: 'Whole number; optional.' },
  { key: 'interactions', header: 'Interactions', kind: 'count', required: false, example: 640, help: 'Likes + comments + shares + saves; optional.' },
  { key: 'leads', header: 'Leads generated', kind: 'count', required: true, example: 6, help: 'DMs, calls and forms the team counts as leads.' },
  { key: 'notes', header: 'Notes', kind: 'text', required: false, example: 'EXAMPLE: Bridal reel did well', help: 'Optional. A row whose notes start with EXAMPLE: is skipped.' },
]);

const blank = (v) => v === null || v === undefined || (typeof v === 'string' && v.trim() === '');
const pad = (n) => String(n).padStart(2, '0');

/** The Monday of the week that holds `ymd` ('YYYY-MM-DD'). */
export function mondayOf(ymd) {
  const [y, m, d] = ymd.split('-').map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = Sunday
  return addDaysYmd(ymd, -((dow + 6) % 7));
}

function validYmd(y, m, d) {
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? `${y}-${pad(m)}-${pad(d)}` : null;
}

function readDate(raw) {
  if (raw instanceof Date) {
    return Number.isNaN(raw.getTime()) ? null : validYmd(raw.getUTCFullYear(), raw.getUTCMonth() + 1, raw.getUTCDate());
  }
  const s = String(raw).trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (m) return validYmd(Number(m[1]), Number(m[2]), Number(m[3]));
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s);
  if (m) return validYmd(Number(m[3]), Number(m[2]), Number(m[1]));
  return null;
}

function readCount(raw) {
  if (typeof raw === 'number') return Number.isSafeInteger(raw) && raw >= 0 ? raw : null;
  const s = String(raw).trim().replace(/,/g, '');
  return /^\d{1,12}$/.test(s) ? Number(s) : null;
}

/**
 * '@' plus the lower-cased name, whatever '@'s were typed ('VastraSanskara' and '@vastrasanskara'
 * are one account). Null when nothing is left or the name has a space inside.
 */
export function normaliseHandle(raw) {
  const name = String(raw ?? '').trim().replace(/^@+/, '').toLowerCase();
  return name && !/\s/.test(name) ? `@${name}` : null;
}

/** One account (platform and handle): its id ('Instagram|@a', the summary's `account`) and label. */
export const marketingAccount = ({ platform, handle }) => ({ id: `${platform}|${handle}`, platform, handle, label: `${platform} · ${handle}` });

/** The template's example row (and any row copied from it) has notes starting `EXAMPLE:` (exact case). */
const isExample = (notes) => typeof notes === 'string' && notes.trim().startsWith('EXAMPLE:');

/**
 * Reads one sheet row. `cells` is keyed by column key (raw cell values). Answers
 * `{ data, errors }`; `errors` is `[{ column, message }]` and `data` is null when there are any.
 * An example row answers `{ data: null, errors: [], example: true }` and is not read.
 */
export function parseMarketingRow(cells) {
  if (isExample(cells.notes)) return { data: null, errors: [], example: true };
  const data = {};
  const errors = [];
  for (const col of MARKETING_COLUMNS) {
    const raw = cells[col.key];
    const fail = (message) => errors.push({ column: col.header, message });
    if (blank(raw)) {
      if (col.required) fail('This is required.');
      else data[col.key] = col.kind === 'text' ? '' : null;
      continue;
    }
    if (col.kind === 'date') {
      const ymd = readDate(raw);
      if (!ymd) fail('Use a date such as 2026-11-30.');
      else data.weekStart = mondayOf(ymd);
    } else if (col.kind === 'platform') {
      const found = MARKETING_PLATFORMS.find((p) => p.toLowerCase() === String(raw).trim().toLowerCase());
      if (!found) fail(`Choose one of: ${MARKETING_PLATFORMS.join(', ')}.`);
      else data.platform = found;
    } else if (col.kind === 'handle') {
      const handle = normaliseHandle(raw);
      if (!handle) fail('Write the account name without spaces, e.g. @vastrasanskara.');
      else if (handle.length > 100) fail('This is too long.');
      else data.handle = handle;
    } else if (col.kind === 'count') {
      const n = readCount(raw);
      if (n === null) fail('Write a whole number, 0 or more.');
      else data[col.key] = n;
    } else {
      const text = String(raw).trim();
      if (text.length > 500) fail('Keep this under 500 characters.');
      else data[col.key] = text;
    }
  }
  return errors.length ? { data: null, errors } : { data, errors: [] };
}

/** Body of a preview or save: the stored file's key (from the files API) and its name. */
export const marketingUploadSchema = z.strictObject({
  fileKey: z.string().min(1).max(300),
  fileName: z.string().trim().min(1).max(120).optional(),
});
