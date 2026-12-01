import { Router } from 'express';
import { z } from 'zod';
import { MARKETING_PLATFORMS, marketingUploadSchema, normaliseHandle } from '@vs/shared';
import { actorFrom, requirePermission } from '../../core/auth/middleware.js';
import { contentDisposition } from '../../core/http.js';
import { validate } from '../../core/validate.js';
import { idempotent } from '../../core/idempotency.js';
import { marketingSummary, previewUpload, saveUpload } from './service.js';
import { marketingTemplate } from './sheet.js';

const VIEW = 'marketing.view';
const HANDLE_MESSAGE = 'Write the account name without spaces, e.g. @vastrasanskara.';
const handleParam = z
  .string()
  .max(100)
  .transform((v, ctx) => normaliseHandle(v) ?? (ctx.addIssue({ code: 'custom', message: HANDLE_MESSAGE }), z.NEVER));
// 'Instagram|@vastrasanskara': one platform's account (the page's account picker).
const accountParam = z
  .string()
  .max(130)
  .transform((v, ctx) => {
    const cut = v.indexOf('|');
    const platform = MARKETING_PLATFORMS.find((p) => p.toLowerCase() === v.slice(0, cut).trim().toLowerCase());
    const handle = cut > 0 ? normaliseHandle(v.slice(cut + 1)) : null;
    if (platform && handle) return { platform, handle };
    ctx.addIssue({ code: 'custom', message: 'Choose an account from the list.' });
    return z.NEVER;
  });
const summaryQuery = z.strictObject({
  account: accountParam.optional(),
  handle: handleParam.optional(),
  weeks: z.coerce.number().int().min(4).max(52).default(12),
});
const WRITE = 'marketing.write';
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** The marketing team's weekly numbers: template and upload (operations, admin). */
export function marketingRouter(storage) {
  const router = Router();

  router.get('/summary', requirePermission(VIEW), validate({ query: summaryQuery }), async (req, res) => {
    res.json(await marketingSummary(req.user.branchId, req.validatedQuery));
  });

  router.get('/template.xlsx', requirePermission(WRITE), async (req, res) => {
    res.set('Content-Type', XLSX);
    res.set('Content-Disposition', contentDisposition('Marketing weekly template.xlsx'));
    res.set('Cache-Control', 'no-store');
    res.send(await marketingTemplate());
  });

  router.post('/uploads/preview', requirePermission(WRITE), validate({ body: marketingUploadSchema }), async (req, res) => {
    res.json(await previewUpload(req.user.branchId, req.body, { storage }));
  });

  router.post('/uploads', requirePermission(WRITE), validate({ body: marketingUploadSchema }), idempotent(), async (req, res) => {
    res.json(await saveUpload(req.user.branchId, req.body, actorFrom(req), { storage }));
  });

  return router;
}
