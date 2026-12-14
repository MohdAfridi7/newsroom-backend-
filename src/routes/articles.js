import { Router } from 'express';
import { z } from 'zod';
import Article from '../models/Article.js';
import Media from '../models/Media.js';
import { requireAuth, requirePerm, logActivity } from '../middleware/auth.js';
import { validate } from '../middleware/misc.js';
import { asyncHandler, HttpError, slugify, uniqueSlug, cleanHtml, readingTime, paginate, escapeRegex } from '../utils/helpers.js';
import { articleOut, ARTICLE_POPULATE } from '../utils/serialize.js';
import { getSettings, articleSeo } from '../utils/seo.js';

const r = Router(); r.use(requireAuth);
const oid = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');
const tr = z.object({
  title: z.string().max(250).optional(), subtitle: z.string().max(500).optional(), excerpt: z.string().max(600).optional(), content: z.string().optional(), slug: z.string().max(250).optional(),
  seoTitle: z.string().max(120).optional(), metaDescription: z.string().max(320).optional(), canonicalUrl: z.string().url().optional().or(z.literal('')),
  ogTitle: z.string().max(120).optional(), ogDescription: z.string().max(320).optional(),
}).partial();
const body = z.object({
  translations: z.object({ en: tr.optional(), hi: tr.optional() }).optional(),
  category: oid.nullable().optional(), categories: z.array(oid).optional(), tags: z.array(z.string().max(60)).max(30).optional(),
  author: oid.nullable().optional(), coAuthors: z.array(oid).optional(), editor: oid.nullable().optional(),
  featuredImage: oid.nullable().optional(),
  image: z.object({ caption: z.object({ en: z.string().optional(), hi: z.string().optional() }).optional(), credit: z.string().optional(), alt: z.object({ en: z.string().optional(), hi: z.string().optional() }).optional(), focal: z.object({ x: z.number().min(0).max(100), y: z.number().min(0).max(100) }).optional() }).optional(),
  flags: z.object({ breaking: z.boolean(), featured: z.boolean(), editorsPick: z.boolean(), trending: z.boolean(), exclusive: z.boolean(), sponsored: z.boolean(), opinion: z.boolean() }).partial().optional(),
  seo: z.object({ focusKeyword: z.string().optional(), ogImage: oid.nullable().optional(), noindex: z.boolean().optional(), nofollow: z.boolean().optional() }).optional(),
  publishAt: z.string().datetime().nullable().optional(),
}).strict();

async function applyBody(a, b, req) {
  for (const l of ['en', 'hi']) {
    const t = b.translations?.[l]; if (!t) continue;
    const cur = a.translations[l]; const before = { title: cur.title, content: cur.content };
    for (const k of Object.keys(t)) cur[k] = k === 'content' ? cleanHtml(t[k]) : t[k];
    if (t.content !== undefined) a.readingTime = { ...(a.readingTime?.toObject?.() || a.readingTime || {}), [l]: readingTime(cur.content) };
    if (l === 'hi' && (cur.title || cur.content) && (cur.title !== before.title || cur.content !== before.content)) { // only real edits reset review
      if (cur.reviewStatus === 'reviewed') cur.reviewStatus = 'pending'; // edited after review -> needs re-review
      else if (cur.reviewStatus === 'missing') cur.reviewStatus = 'draft';
      cur.translatedBy = req.user._id;
    }
  }
  for (const k of ['category', 'categories', 'tags', 'author', 'coAuthors', 'editor', 'featuredImage', 'flags']) if (b[k] !== undefined) a[k] = k === 'flags' ? { ...(a.flags?.toObject?.() || {}), ...b[k] } : b[k];
  if (b.image) a.image = { ...(a.image?.toObject?.() || {}), ...b.image };
  if (b.seo) a.seo = { ...(a.seo?.toObject?.() || {}), ...b.seo };
  if (b.publishAt !== undefined) a.publishAt = b.publishAt;
  // slugs: en from title (or explicit); hi falls back to en slug so /hi/news/<same-slug> works
  const en = a.translations.en, hi = a.translations.hi, wantEn = b.translations?.en?.slug, wantHi = b.translations?.hi?.slug;
  if (en.title && (!en.slug || wantEn)) { const base = slugify(wantEn || en.title); if (base !== en.slug) en.slug = await uniqueSlug(Article, 'translations.en.slug', base, a._id); }
  if (hi.title || hi.content) {
    if (wantHi) hi.slug = await uniqueSlug(Article, 'translations.hi.slug', slugify(wantHi), a._id);
    else if (!hi.slug) hi.slug = en.slug;
  }
}
const canEdit = (req, a) => req.can('article:edit_any') || (req.can('article:edit_own') && String(a.createdBy) === String(req.user._id));
async function load(req) {
  const a = await Article.findById(req.params.id); if (!a) throw new HttpError(404, 'Article not found');
  if (!canEdit(req, a) && !req.can('article:review')) throw new HttpError(403, 'Not allowed to access this article'); return a;
}
const full = (a) => Article.findById(a._id).populate([...ARTICLE_POPULATE, { path: 'createdBy', select: 'name email' }, { path: 'editor', select: 'name email' }]);

r.get('/', requirePerm('article:create', 'article:edit_own', 'article:edit_any', 'article:review'), asyncHandler(async (req, res) => {
  const { page, limit, skip } = paginate(req.query); const q = {};
  if (!req.can('article:edit_any') && !req.can('article:review')) q.createdBy = req.user._id;
  if (req.query.status) q.status = req.query.status;
  if (req.query.category) q.category = req.query.category;
  if (req.query.author) q.author = req.query.author;
  if (req.query.q) { const rx = new RegExp(escapeRegex(req.query.q), 'i'); q.$or = [{ 'translations.en.title': rx }, { 'translations.hi.title': rx }, { tags: rx }]; }
  const [items, total] = await Promise.all([
    Article.find(q).sort(req.query.sort || '-updatedAt').skip(skip).limit(limit).select('-translations.en.content -translations.hi.content').populate([{ path: 'category', select: 'name slug' }, { path: 'author', select: 'name slug' }, { path: 'createdBy', select: 'name' }, { path: 'featuredImage' }]),
    Article.countDocuments(q)]);
  res.json({ success: true, items, total, page, pages: Math.ceil(total / limit) });
}));
r.get('/review-queue', requirePerm('article:review'), asyncHandler(async (_req, res) => {
  const items = await Article.find({ $or: [{ status: 'pending_review' }, { 'translations.hi.reviewStatus': 'pending' }] }).sort('updatedAt').select('-translations.en.content -translations.hi.content').populate('category author createdBy');
  res.json({ success: true, items });
}));
r.post('/', requirePerm('article:create'), validate(body), asyncHandler(async (req, res) => {
  const a = new Article({ createdBy: req.user._id, status: 'draft' }); await applyBody(a, req.body, req);
  if (!a.translations.en.title) throw new HttpError(422, 'English headline is required');
  await a.save(); logActivity(req, 'article.create', 'Article', a._id, { title: a.translations.en.title });
  res.status(201).json({ success: true, article: await full(a) });
}));
r.get('/:id', asyncHandler(async (req, res) => { const a = await load(req); res.json({ success: true, article: await full(a) }); }));
r.put('/:id', validate(body), asyncHandler(async (req, res) => {
  const a = await load(req); if (!canEdit(req, a)) throw new HttpError(403, 'You cannot edit this article');
  if (['published', 'scheduled'].includes(a.status) && !req.can('article:publish')) throw new HttpError(403, 'Editing live articles requires publish permission');
  await applyBody(a, req.body, req); await a.save(); logActivity(req, 'article.update', 'Article', a._id);
  res.json({ success: true, article: await full(a) });
}));
r.delete('/:id', requirePerm('article:delete'), asyncHandler(async (req, res) => { const a = await load(req); await a.deleteOne(); logActivity(req, 'article.delete', 'Article', a._id); res.json({ success: true }); }));

// ----- Editorial workflow -----
const FLOW = {
  submit: { from: ['draft', 'unpublished'], to: 'pending_review', perm: ['article:create'] },
  approve: { from: ['pending_review'], to: 'approved', perm: ['article:review'] },
  reject: { from: ['pending_review', 'approved'], to: 'draft', perm: ['article:review'] },
  publish: { from: ['draft', 'pending_review', 'approved', 'scheduled', 'unpublished'], to: 'published', perm: ['article:publish'] },
  schedule: { from: ['draft', 'pending_review', 'approved', 'unpublished'], to: 'scheduled', perm: ['article:publish'] },
  unpublish: { from: ['published', 'scheduled'], to: 'unpublished', perm: ['article:publish'] },
  archive: { from: ['draft', 'pending_review', 'approved', 'published', 'unpublished', 'scheduled'], to: 'archived', perm: ['article:publish'] },
  restore: { from: ['archived'], to: 'draft', perm: ['article:publish'] },
};
r.post('/:id/transition', validate(z.object({ action: z.enum(Object.keys(FLOW)), publishAt: z.string().datetime().optional(), notes: z.string().max(1000).optional() })), asyncHandler(async (req, res) => {
  const a = await load(req); const f = FLOW[req.body.action];
  if (!f.perm.some((p) => req.can(p))) throw new HttpError(403, `Permission required: ${f.perm.join(', ')}`);
  if (req.body.action === 'submit' && !canEdit(req, a)) throw new HttpError(403, 'Not your article');
  if (!f.from.includes(a.status)) throw new HttpError(409, `Cannot ${req.body.action} an article in "${a.status}" state`);
  if (['publish', 'schedule', 'submit'].includes(req.body.action)) {
    const en = a.translations.en; const miss = [];
    if (!en.title) miss.push('English headline'); if (!en.content) miss.push('English content'); if (!a.category) miss.push('category'); if (!a.author) miss.push('author');
    if (miss.length) throw new HttpError(422, 'Missing required fields: ' + miss.join(', '));
  }
  if (req.body.action === 'schedule') {
    const when = new Date(req.body.publishAt || a.publishAt); if (!(when > new Date())) throw new HttpError(422, 'Schedule time must be in the future'); a.publishAt = when;
  }
  if (req.body.action === 'publish') { a.publishedAt = a.publishedAt || new Date(); a.publishAt = undefined; }
  if (req.body.action === 'reject') a.reviewNotes = req.body.notes;
  if (req.body.action === 'approve') a.editor = req.user._id;
  a.status = f.to; await a.save(); logActivity(req, `article.${req.body.action}`, 'Article', a._id);
  res.json({ success: true, article: await full(a) });
}));

// ----- Hindi translation workflow -----
r.post('/:id/translation/review', validate(z.object({ action: z.enum(['approve', 'request_changes', 'submit']) })), asyncHandler(async (req, res) => {
  const a = await load(req); const hi = a.translations.hi;
  if (req.body.action === 'submit' ? !req.can('article:create') : !req.can('translation:review')) throw new HttpError(403, 'Permission denied for this translation action');
  if (!hi.title || !hi.content) throw new HttpError(422, 'Hindi headline and content are required');
  const m = { approve: 'reviewed', request_changes: 'draft', submit: 'pending' }[req.body.action]; hi.reviewStatus = m;
  if (m === 'reviewed') { hi.reviewedBy = req.user._id; hi.reviewedAt = new Date(); }
  await a.save(); logActivity(req, 'translation.' + req.body.action, 'Article', a._id); res.json({ success: true, reviewStatus: m });
}));
// Pluggable machine-translation draft: set TRANSLATE_API_URL to a service returning {title,subtitle,excerpt,content}. Always lands as 'draft' for human review.
r.post('/:id/translation/generate', requirePerm('article:create'), asyncHandler(async (req, res) => {
  const a = await load(req); const url = process.env.TRANSLATE_API_URL;
  if (!url) throw new HttpError(501, 'No machine translation provider configured (TRANSLATE_API_URL). Enter Hindi manually.');
  const en = a.translations.en; const resp = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', authorization: process.env.TRANSLATE_API_KEY ? `Bearer ${process.env.TRANSLATE_API_KEY}` : undefined }, body: JSON.stringify({ from: 'en', to: 'hi', fields: { title: en.title, subtitle: en.subtitle, excerpt: en.excerpt, content: en.content } }) });
  if (!resp.ok) throw new HttpError(502, 'Translation provider failed'); const j = await resp.json();
  Object.assign(a.translations.hi, { title: j.title, subtitle: j.subtitle, excerpt: j.excerpt, content: cleanHtml(j.content || ''), reviewStatus: 'draft', translatedBy: req.user._id });
  await a.save(); res.json({ success: true, article: await full(a) });
}));
// Live preview: same payload the public site would get (works for drafts)
r.get('/:id/preview', asyncHandler(async (req, res) => {
  const a = await Article.findById(req.params.id).populate(ARTICLE_POPULATE); if (!a) throw new HttpError(404, 'Not found');
  const l = req.query.lang === 'hi' ? 'hi' : 'en'; a.publishedAt = a.publishedAt || new Date(); const out = articleOut(a, l, { full: true });
  res.json({ success: true, article: out, seo: articleSeo(a, l, await getSettings(), out) });
}));
export default r;
