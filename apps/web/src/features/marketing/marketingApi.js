import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../../lib/api.js';
import { downloadFile } from '../../lib/download.js';
import { uploadFile } from '../../lib/upload.js';
import { IMPORT_MAX_BYTES, spreadsheetType } from '../imports/importsApi.js';

export const MARKETING_KEY = ['marketing'];
export const MARKETING_MAX_BYTES = IMPORT_MAX_BYTES;

/**
 * GET /v1/marketing/summary for one account (`account` is its id, 'Instagram|@handle') or all
 * when empty, last 12 weeks.
 */
export function useMarketingSummary(account, { enabled = true } = {}) {
  return useQuery({
    queryKey: [...MARKETING_KEY, 'summary', account || null],
    queryFn: () => apiFetch('/v1/marketing/summary', { query: account ? { account } : {} }),
    staleTime: 60_000,
    enabled,
  });
}

/** Saves the empty weekly sheet. */
export const downloadMarketingTemplate = () => downloadFile('/v1/marketing/template.xlsx', { fallbackName: 'Marketing weekly template.xlsx' });

/**
 * Uploads a filled sheet and asks what saving it would do: `mutate(file)` resolves to
 * `{ fileKey, fileName, rows, counts, idempotencyKey }`. The key is made once per checked file so a
 * repeated "Save week" for the same file is saved once.
 */
export function usePreviewWeek() {
  return useMutation({
    mutationFn: async (file) => {
      const fileKey = await uploadFile(file, 'marketing_sheet', { contentType: spreadsheetType(file) });
      const fileName = file.name.slice(0, 120);
      const preview = await apiFetch('/v1/marketing/uploads/preview', { method: 'POST', body: { fileKey, fileName } });
      return { ...preview, fileKey, fileName, idempotencyKey: crypto.randomUUID() };
    },
  });
}

/** Saves a checked sheet's ready and replacing rows: `mutate({ fileKey, fileName, idempotencyKey })`. */
export function useSaveWeek() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ fileKey, fileName, idempotencyKey }) =>
      apiFetch('/v1/marketing/uploads', { method: 'POST', body: { fileKey, fileName }, idempotencyKey }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: MARKETING_KEY }),
  });
}

/** How each scorecard status reads and its theme colour. */
export const STATUS = {
  on_track: { label: 'On track', colour: 'var(--vs-sage)' },
  slipping: { label: 'Slipping', colour: 'var(--vs-bronze)' },
  off_track: { label: 'Off track', colour: 'var(--vs-kumkum)' },
  no_data: { label: 'Not enough data', colour: 'var(--vs-rule)' },
};

/**
 * The verdict's tone: every scored goal met is on track, at least half met is slipping, fewer is
 * off track; nothing scored yet has no tone.
 */
export function verdictTone({ met, total }) {
  if (!total) return 'no_data';
  if (met === total) return 'on_track';
  return met * 2 >= total ? 'slipping' : 'off_track';
}

/** The verdict banner's words per tone, matching the API's headline (on track / mostly on track / needs attention). */
export const VERDICT_WORDS = { on_track: 'On track', slipping: 'Mostly on track', off_track: 'Needs attention', no_data: 'Not scored yet' };

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** '23 Nov' for a week's Monday; '28 Dec 2026' with `withYear`. */
export const weekLabel = (ymd, withYear = false) => `${Number(ymd.slice(8, 10))} ${MONTHS[Number(ymd.slice(5, 7)) - 1]}${withYear ? ` ${ymd.slice(0, 4)}` : ''}`;

/** Whether a run of weeks crosses into another year (its labels then carry the year). */
export const crossesYear = (weeks) => weeks.length > 0 && weeks[0].weekStart.slice(0, 4) !== weeks.at(-1).weekStart.slice(0, 4);

/** '2,060' (Indian grouping), '—' for none. */
export const count = (n) => (n === null || n === undefined ? '—' : Math.round(n).toLocaleString('en-IN'));
