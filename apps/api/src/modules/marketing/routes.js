import { Router } from 'express';
import { actorFrom, requirePermission } from '../../core/auth/middleware.js';
import { contentDisposition } from '../../core/http.js';
import { idempotent } from '../../core/idempotency.js';
import { previewUpload, saveUpload } from './service.js';
import { marketingTemplate } from './sheet.js';
import { singleFile } from './upload.js';

const WRITE = 'marketing.write';
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** The marketing team's weekly numbers: template and upload (operations, admin). */
export function marketingRouter() {
  const router = Router();

  router.get('/template.xlsx', requirePermission(WRITE), async (req, res) => {
    res.set('Content-Type', XLSX);
    res.set('Content-Disposition', contentDisposition('Marketing weekly template.xlsx'));
    res.set('Cache-Control', 'no-store');
    res.send(await marketingTemplate());
  });

  router.post('/uploads/preview', requirePermission(WRITE), singleFile, async (req, res) => {
    res.json(await previewUpload(req.user.branchId, req.file.buffer));
  });

  router.post('/uploads', requirePermission(WRITE), singleFile, idempotent(), async (req, res) => {
    res.json(await saveUpload(req.user.branchId, req.file.buffer, req.file.fileName, actorFrom(req)));
  });

  return router;
}
