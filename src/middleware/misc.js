import multer from 'multer';
import { ZodError } from 'zod';
import { HttpError } from '../utils/helpers.js';
export const validate = (schema, src = 'body') => (req, _res, next) => {
  const r = schema.safeParse(req[src]);
  if (!r.success) return next(new HttpError(422, 'Validation failed', r.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }))));
  req[src] = r.data; next();
};
const IMG = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'];
const VID = ['video/mp4', 'video/webm', 'video/quicktime'];
export const upload = multer({
  storage: multer.memoryStorage(), limits: { fileSize: 50 * 1024 * 1024, files: 3, fields: 20, parts: 30 },
  fileFilter: (_req, f, cb) => (IMG.includes(f.mimetype) || VID.includes(f.mimetype) ? cb(null, true) : cb(new HttpError(415, 'Unsupported file type: ' + f.mimetype))),
});

export function hasValidFileSignature(buffer, mimetype) {
  if (!Buffer.isBuffer(buffer)) return false;
  const starts = (...bytes) => bytes.every((b, i) => buffer[i] === b);
  if (mimetype === 'image/jpeg') return starts(0xff, 0xd8, 0xff);
  if (mimetype === 'image/png') return starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
  if (mimetype === 'image/gif') return buffer.subarray(0, 6).toString('ascii').match(/^GIF8[79]a$/) !== null;
  if (mimetype === 'image/webp') return buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP';
  if (mimetype === 'image/avif') return buffer.subarray(4, 8).toString('ascii') === 'ftyp' && /avis|avif/.test(buffer.subarray(8, 16).toString('ascii'));
  if (mimetype === 'video/mp4' || mimetype === 'video/quicktime') return buffer.subarray(4, 8).toString('ascii') === 'ftyp';
  if (mimetype === 'video/webm') return starts(0x1a, 0x45, 0xdf, 0xa3);
  return false;
}

export const MAX_IMAGE = 10 * 1024 * 1024;
export const isVideo = (m) => VID.includes(m);
export const notFound = (req, _res, next) => next(new HttpError(404, `Route not found: ${req.method} ${req.originalUrl}`));
export function errorHandler(err, _req, res, _next) {
  let status = err.status || 500, message = err.message, details = err.details;
  if (err instanceof ZodError) { status = 422; details = err.issues; message = 'Validation failed'; }
  else if (err.name === 'ValidationError') { status = 422; details = Object.values(err.errors).map((e) => ({ path: e.path, message: e.message })); }
  else if (err.name === 'CastError') { status = 400; message = 'Invalid ' + err.path; }
  else if (err.code === 11000) { status = 409; message = 'Duplicate value: ' + Object.keys(err.keyValue || {}).join(', '); }
  else if (err.code === 'LIMIT_FILE_SIZE') { status = 413; message = 'File too large (maximum 50MB per file)'; }
  else if (['LIMIT_FILE_COUNT', 'LIMIT_PART_COUNT', 'LIMIT_FIELD_COUNT'].includes(err.code)) { status = 413; message = 'Too many upload files or form fields'; }
  else if (err.code === 'LIMIT_UNEXPECTED_FILE') { status = 400; message = 'Unexpected upload field'; }
  if (status >= 500) console.error(err);
  res.status(status).json({ success: false, message: status >= 500 && process.env.NODE_ENV === 'production' ? 'Internal server error' : message, details });
}
