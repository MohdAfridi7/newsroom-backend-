import { Router } from 'express';
import { z } from 'zod';
import Media from '../models/Media.js';
import Article from '../models/Article.js';
import { Category, Author } from '../models/Taxonomy.js';
import { Advertisement, Setting } from '../models/misc.js';
import User from '../models/User.js';
import { requireAuth, requirePerm, logActivity } from '../middleware/auth.js';
import { upload, validate, MAX_IMAGE, isVideo, hasValidFileSignature } from '../middleware/misc.js';
import { uploadBuffer, destroyAsset } from '../config/cloudinary.js';
import { asyncHandler, HttpError, paginate, escapeRegex } from '../utils/helpers.js';

const r = Router(); r.use(requireAuth, requirePerm('media:manage'));
const FOLDERS = { featured: 'articles/featured', inline: 'articles/inline', author: 'authors', category: 'categories', logo: 'branding', advertisement: 'ads', general: 'library' };
const usage = z.enum(Object.keys(FOLDERS)).default('general');
const meta = z.object({ alt_en: z.string().optional(), alt_hi: z.string().optional(), caption_en: z.string().optional(), caption_hi: z.string().optional(), credit: z.string().optional() });

async function ingest(file, usageKey, req, extra = {}) {
  const video = isVideo(file.mimetype);
  if (!hasValidFileSignature(file.buffer, file.mimetype)) throw new HttpError(415, 'File content does not match its declared media type');
  if (!video && file.size > MAX_IMAGE) throw new HttpError(413, 'Images must be 10MB or smaller');
  const res = await uploadBuffer(file.buffer, { folder: `newsroom/${FOLDERS[usageKey]}`, resource_type: video ? 'video' : 'image' });
  return { public_id: res.public_id, secure_url: res.secure_url, resource_type: res.resource_type, format: res.format, width: res.width, height: res.height, bytes: res.bytes, folder: `newsroom/${FOLDERS[usageKey]}`, originalName: file.originalname, usage: usageKey, uploadedBy: req.user._id, ...extra };
}
const mapMeta = (b) => ({ ...(b.alt_en !== undefined || b.alt_hi !== undefined ? { alt: { en: b.alt_en || '', hi: b.alt_hi || '' } } : {}), ...(b.caption_en !== undefined || b.caption_hi !== undefined ? { caption: { en: b.caption_en || '', hi: b.caption_hi || '' } } : {}), ...(b.credit !== undefined ? { credit: b.credit } : {}) });

r.get('/', asyncHandler(async (req, res) => {
  const { page, limit, skip } = paginate({ limit: 24, ...req.query }); const q = {};
  if (req.query.type) q.resource_type = req.query.type; if (req.query.usage) q.usage = req.query.usage;
  if (req.query.q) { const rx = new RegExp(escapeRegex(req.query.q), 'i'); q.$or = [{ originalName: rx }, { credit: rx }, { 'alt.en': rx }, { 'alt.hi': rx }, { 'caption.en': rx }]; }
  const [items, total] = await Promise.all([Media.find(q).sort('-createdAt').skip(skip).limit(limit), Media.countDocuments(q)]);
  res.json({ success: true, items, total, page, pages: Math.ceil(total / limit) });
}));
r.post('/upload', upload.array('files', 3), asyncHandler(async (req, res) => {
  if (!req.files?.length) throw new HttpError(400, 'No files uploaded');
  const u = usage.parse(req.body.usage); const m = mapMeta(meta.parse(req.body)); const out = [];
  for (const f of req.files) { const data = await ingest(f, u, req, m); try { out.push(await Media.create(data)); } catch (e) { await destroyAsset(data.public_id, data.resource_type); throw e; } }
  logActivity(req, 'media.upload', 'Media', out.map((o) => o._id).join(','), { count: out.length });
  res.status(201).json({ success: true, items: out });
}));
r.get('/:id', asyncHandler(async (req, res) => { const m = await Media.findById(req.params.id); if (!m) throw new HttpError(404, 'Media not found'); res.json({ success: true, media: m }); }));
r.patch('/:id', validate(meta.extend({ focal_x: z.number().min(0).max(100).optional(), focal_y: z.number().min(0).max(100).optional() })), asyncHandler(async (req, res) => {
  const m = await Media.findById(req.params.id); if (!m) throw new HttpError(404, 'Media not found');
  const b = req.body; const mm = mapMeta(b); if (mm.alt) m.alt = mm.alt; if (mm.caption) m.caption = mm.caption; if (mm.credit !== undefined) m.credit = mm.credit;
  if (b.focal_x !== undefined) m.focal.x = b.focal_x; if (b.focal_y !== undefined) m.focal.y = b.focal_y;
  await m.save(); res.json({ success: true, media: m });
}));
// Replace keeps the same Media _id so every reference stays valid; old Cloudinary asset is removed afterwards.
r.put('/:id/replace', upload.single('file'), asyncHandler(async (req, res) => {
  const m = await Media.findById(req.params.id); if (!m) throw new HttpError(404, 'Media not found'); if (!req.file) throw new HttpError(400, 'No file uploaded');
  const data = await ingest(req.file, m.usage, req); const old = { id: m.public_id, type: m.resource_type, ext: m.external };
  Object.assign(m, { external: false, public_id: data.public_id, secure_url: data.secure_url, resource_type: data.resource_type, format: data.format, width: data.width, height: data.height, bytes: data.bytes, folder: data.folder, originalName: data.originalName });
  try { await m.save(); } catch (e) { await destroyAsset(data.public_id, data.resource_type); throw e; }
  if (!old.ext) await destroyAsset(old.id, old.type); logActivity(req, 'media.replace', 'Media', m._id); res.json({ success: true, media: m });
}));
async function references(id) {
  const [a, c, au, ad, u, s] = await Promise.all([
    Article.countDocuments({ $or: [{ featuredImage: id }, { 'seo.ogImage': id }] }), Category.countDocuments({ $or: [{ image: id }, { 'seo.en.ogImage': id }, { 'seo.hi.ogImage': id }] }), Author.countDocuments({ $or: [{ photo: id }, { 'seo.en.ogImage': id }, { 'seo.hi.ogImage': id }] }), Advertisement.countDocuments({ image: id }), User.countDocuments({ avatar: id }), Setting.countDocuments({ 'value.logoMediaId': { $in: [String(id), id] } }),
  ]); return { articles: a, categories: c, authors: au, ads: ad, users: u, settings: s, total: a + c + au + ad + u + s };
}
r.get('/:id/usage', asyncHandler(async (req, res) => res.json({ success: true, references: await references(req.params.id) })));
// Delete: refuse when referenced unless ?force=true, in which case references are cleared first (no dangling ids, no orphaned assets).
r.delete('/:id', asyncHandler(async (req, res) => {
  const m = await Media.findById(req.params.id); if (!m) throw new HttpError(404, 'Media not found');
  const refs = await references(m._id);
  if (refs.total && req.query.force !== 'true') throw new HttpError(409, 'Media is in use', refs);
  if (refs.total) await Promise.all([
    Article.updateMany({ featuredImage: m._id }, { $unset: { featuredImage: 1 } }), Article.updateMany({ 'seo.ogImage': m._id }, { $unset: { 'seo.ogImage': 1 } }),
    Category.updateMany({ image: m._id }, { $unset: { image: 1 } }), Category.updateMany({ $or: [{ 'seo.en.ogImage': m._id }, { 'seo.hi.ogImage': m._id }] }, { $unset: { 'seo.en.ogImage': 1, 'seo.hi.ogImage': 1 } }), Author.updateMany({ photo: m._id }, { $unset: { photo: 1 } }), Author.updateMany({ $or: [{ 'seo.en.ogImage': m._id }, { 'seo.hi.ogImage': m._id }] }, { $unset: { 'seo.en.ogImage': 1, 'seo.hi.ogImage': 1 } }), Advertisement.updateMany({ image: m._id }, { $unset: { image: 1 } }), User.updateMany({ avatar: m._id }, { $unset: { avatar: 1 } }), Setting.updateMany({ 'value.logoMediaId': { $in: [String(m._id), m._id] } }, { $unset: { 'value.logoMediaId': 1 } }),
  ]);
  if (!m.external) await destroyAsset(m.public_id, m.resource_type); await m.deleteOne(); logActivity(req, 'media.delete', 'Media', m._id); res.json({ success: true });
}));
export default r;
