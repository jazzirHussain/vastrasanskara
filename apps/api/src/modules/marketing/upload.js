// Reads one uploaded file from a multipart/form-data request (field "file"), without a
// multipart library: the whole body is buffered (capped), then the file part is cut out.
import express from 'express';
import { AppError } from '../../core/errors.js';

const MAX_BYTES = 5 * 1024 * 1024;
const raw = express.raw({ type: (req) => /^multipart\/form-data/i.test(req.get('Content-Type') ?? ''), limit: MAX_BYTES + 64 * 1024 });

const missing = () => new AppError(400, 'FILE_REQUIRED', 'Choose a file to upload.');

function filePart(body, boundary) {
  const delim = Buffer.from(`--${boundary}`);
  let pos = body.indexOf(delim);
  while (pos !== -1) {
    const start = pos + delim.length;
    if (body[start] === 0x2d && body[start + 1] === 0x2d) return null; // closing delimiter
    const headEnd = body.indexOf('\r\n\r\n', start);
    if (headEnd === -1) return null;
    const next = body.indexOf(Buffer.from(`\r\n--${boundary}`), headEnd + 4);
    if (next === -1) return null;
    const head = body.subarray(start, headEnd).toString('utf8');
    const name = /name="([^"]*)"/i.exec(head)?.[1];
    const fileName = /filename="([^"]*)"/i.exec(head)?.[1];
    if (name === 'file' && fileName !== undefined) {
      return { buffer: body.subarray(headEnd + 4, next), fileName: fileName.split(/[\/]/).pop().slice(0, 200) || 'upload' };
    }
    pos = body.indexOf(delim, next);
  }
  return null;
}

/**
 * Express middleware: sets `req.file = { buffer, fileName }` and `req.body = { fileName, size }`
 * (small and stable, so `idempotent()` can fingerprint the request).
 */
export function singleFile(req, res, next) {
  raw(req, res, (err) => {
    if (err) return next(err.type === 'entity.too.large' ? new AppError(413, 'FILE_TOO_LARGE', 'This file is over 5 MB.') : err);
    const boundary = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(req.get('Content-Type') ?? '');
    if (!Buffer.isBuffer(req.body) || !boundary) return next(missing());
    const found = filePart(req.body, boundary[1] ?? boundary[2]);
    if (!found || !found.buffer.length) return next(missing());
    if (found.buffer.length > MAX_BYTES) return next(new AppError(413, 'FILE_TOO_LARGE', 'This file is over 5 MB.'));
    req.file = found;
    req.body = { fileName: found.fileName, size: found.buffer.length };
    return next();
  });
}
