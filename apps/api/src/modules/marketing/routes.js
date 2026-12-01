import { Router } from 'express';
import { z } from 'zod';
import { marketingUploadSchema } from '@vs/shared';
import { actorFrom, requirePermission } from '../../core/auth/middleware.js';
import { contentDisposition } from '../../core/http.js';
import { validate } from '../../core/validate.js';
import { idempotent } from '../../core/idempotency.js';
import { marketingSummary, previewUpload, saveUpload } from './service.js';
import { marketingTemplate } from './sheet.js';

const VIEW = 'marketing.view';
const summaryQuery = z.strictObject({
  handle: z.string().trim().min(1).max(100).optional(),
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
