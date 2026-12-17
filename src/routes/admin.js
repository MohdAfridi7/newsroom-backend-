import { Router } from 'express';
import { z } from 'zod';
import User from '../models/User.js';
import Article from '../models/Article.js';
import { Category, Author } from '../models/Taxonomy.js';
import { Role, Setting, Page, Menu, BreakingNews, Comment, Advertisement, Subscriber, Newsletter, ActivityLog, DailyView } from '../models/misc.js';
import { requireAuth, requirePerm, logActivity, clearPermCache } from '../middleware/auth.js';
import { validate } from '../middleware/misc.js';
import { asyncHandler, HttpError, slugify, uniqueSlug, paginate, escapeRegex, cleanAdHtml } from '../utils/helpers.js';
import { PERMISSIONS } from '../config/permissions.js';
import mediaRouter from './media.js';
import articlesRouter from './articles.js';

const r = Router();
r.use('/articles', articlesRouter);
r.use('/media', mediaRouter);
r.use(requireAuth);
const ok = (res, d = {}) => res.json({ success: true, ...d });

// Lightweight lookups for editor dropdowns (any authenticated staff user)
r.get('/lookups', asyncHandler(async (_req, res) => {
  const [c, a, u] = await Promise.all([Category.find({ active: true }).sort('order').select('name slug'), Author.find({ active: true }).sort('slug').select('name slug'), User.find({ active: true }).select('name role')]);
  ok(res, { categories: c, authors: a, users: u });
}));
// Generic CRUD factory ------------------------------------------------------
function crud(path, Model, { perm, search = [], populate = null, sort = '-createdAt', slugFrom, create, update, hook, rawBody = false }) {
  const rt = Router(); rt.use(requirePerm(perm));
  // Mongoose 9 rejects populate(''); skip population entirely when a resource has no refs.
  const withPopulate = (query) => (populate ? query.populate(populate) : query);
  rt.get('/', asyncHandler(async (req, res) => {
    const { page, limit, skip } = paginate({ limit: 50, ...req.query }); const q = {};
    if (req.query.q && search.length) { const rx = new RegExp(escapeRegex(req.query.q), 'i'); q.$or = search.map((f) => ({ [f]: rx })); }
    for (const k of ['status', 'active', 'placement', 'key']) if (req.query[k] !== undefined) q[k] = req.query[k] === 'true' ? true : req.query[k] === 'false' ? false : req.query[k];
    const [items, total] = await Promise.all([withPopulate(Model.find(q).sort(sort).skip(skip).limit(limit)), Model.countDocuments(q)]);
    ok(res, { items, total, page, pages: Math.ceil(total / limit) });
  }));
  rt.get('/:id', asyncHandler(async (req, res) => { const d = await withPopulate(Model.findById(req.params.id)); if (!d) throw new HttpError(404, 'Not found'); ok(res, { item: d }); }));
  rt.post('/', validate(create || z.object({}).passthrough()), asyncHandler(async (req, res) => {
    const data = { ...req.body }; if (slugFrom) data.slug = await uniqueSlug(Model, 'slug', slugify(data.slug || slugFrom(data)));
    if (hook) await hook(data, req); const d = await Model.create(data); logActivity(req, `${path}.create`, Model.modelName, d._id); res.status(201).json({ success: true, item: (populate ? await d.populate(populate) : d) });
  }));
  rt.put('/:id', validate(update || create || z.object({}).passthrough()), asyncHandler(async (req, res) => {
    const d = await Model.findById(req.params.id); if (!d) throw new HttpError(404, 'Not found'); const data = { ...req.body };
    if (slugFrom && data.slug && data.slug !== d.slug) data.slug = await uniqueSlug(Model, 'slug', slugify(data.slug), d._id); else delete data.slug;
    if (hook) await hook(data, req, d); d.set(data); await d.save(); logActivity(req, `${path}.update`, Model.modelName, d._id); ok(res, { item: (populate ? await d.populate(populate) : d) });
  }));
  rt.delete('/:id', asyncHandler(async (req, res) => {
    const d = await Model.findById(req.params.id); if (!d) throw new HttpError(404, 'Not found');
    if (Model === Category && await Article.exists({ $or: [{ category: d._id }, { categories: d._id }] })) throw new HttpError(409, 'Category has articles; reassign them first');
    if (Model === Author && await Article.exists({ $or: [{ author: d._id }, { coAuthors: d._id }] })) throw new HttpError(409, 'Author has articles; reassign them first');
    await d.deleteOne(); logActivity(req, `${path}.delete`, Model.modelName, d._id); ok(res);
  }));
  r.use('/' + path, rt);
}
const oid = z.string().regex(/^[a-f\d]{24}$/i).nullable().optional();
const bi = z.object({ en: z.string().optional(), hi: z.string().optional() });
const seoL = z.object({ title: z.string().optional(), description: z.string().optional(), canonical: z.string().optional(), ogImage: oid, noindex: z.boolean().optional(), nofollow: z.boolean().optional() }).partial();
const seoB = z.object({ en: seoL.optional(), hi: seoL.optional() }).optional();

crud('categories', Category, { perm: 'category:manage', search: ['name.en', 'name.hi', 'slug'], sort: 'order', populate: 'image', slugFrom: (d) => d.name?.en,
  create: z.object({ name: bi.refine((n) => n.en, 'English name required'), description: bi.optional(), slug: z.string().optional(), image: oid, parent: oid, order: z.number().optional(), showOnHome: z.boolean().optional(), active: z.boolean().optional(), seo: seoB }),
  update: z.object({ name: bi.optional(), description: bi.optional(), slug: z.string().optional(), image: oid, parent: oid, order: z.number().optional(), showOnHome: z.boolean().optional(), active: z.boolean().optional(), seo: seoB }) });
crud('authors', Author, { perm: 'author:manage', search: ['name.en', 'name.hi', 'slug'], populate: 'photo', slugFrom: (d) => d.name?.en,
  create: z.object({ name: bi.refine((n) => n.en, 'English name required'), bio: bi.optional(), designation: bi.optional(), slug: z.string().optional(), photo: oid, user: oid, email: z.string().email().optional().or(z.literal('')), social: z.record(z.string(), z.string()).optional(), active: z.boolean().optional(), seo: seoB }),
  update: z.object({ name: bi.optional(), bio: bi.optional(), designation: bi.optional(), slug: z.string().optional(), photo: oid, user: oid, email: z.string().optional(), social: z.record(z.string(), z.string()).optional(), active: z.boolean().optional(), seo: seoB }) });
crud('breaking-news', BreakingNews, { perm: 'breaking:manage', populate: { path: 'article', select: 'translations.en.title translations.en.slug' }, sort: '-priority -createdAt',
  create: z.object({ text: bi.refine((t) => t.en, 'English text required'), url: z.string().optional(), article: oid, active: z.boolean().optional(), expiresAt: z.string().datetime().nullable().optional(), priority: z.number().optional() }), update: z.object({ text: bi.optional(), url: z.string().optional(), article: oid, active: z.boolean().optional(), expiresAt: z.string().datetime().nullable().optional(), priority: z.number().optional() }) });
crud('advertisements', Advertisement, { perm: 'ad:manage', search: ['name'], populate: 'image',
  create: z.object({ name: z.string().min(1), placement: z.enum(['header', 'sidebar', 'inline', 'footer', 'homepage-mid', 'article-top', 'article-bottom']), image: oid, url: z.string().url().optional().or(z.literal('')), altText: z.string().optional(), html: z.string().max(20000).optional(), active: z.boolean().optional(), startsAt: z.string().datetime().nullable().optional(), endsAt: z.string().datetime().nullable().optional() }),
  update: z.object({ name: z.string().optional(), placement: z.enum(['header', 'sidebar', 'inline', 'footer', 'homepage-mid', 'article-top', 'article-bottom']).optional(), image: oid, url: z.string().url().optional().or(z.literal('')), altText: z.string().optional(), html: z.string().max(20000).optional(), active: z.boolean().optional(), startsAt: z.string().datetime().nullable().optional(), endsAt: z.string().datetime().nullable().optional() }),
  hook: (d) => { if (d.html !== undefined) d.html = cleanAdHtml(d.html); } });
crud('pages', Page, { perm: 'page:manage', search: ['title.en', 'slug'], sort: 'slug', slugFrom: (d) => d.title?.en,
  create: z.object({ title: bi.refine((t) => t.en, 'English title required'), content: bi.optional(), slug: z.string().optional(), seo: z.object({ en: seoL.optional(), hi: seoL.optional() }).optional(), status: z.enum(['draft', 'published']).optional() }),
  update: z.object({ title: bi.optional(), content: bi.optional(), slug: z.string().optional(), seo: z.object({ en: seoL.optional(), hi: seoL.optional() }).optional(), status: z.enum(['draft', 'published']).optional() }),
  hook: async (d) => { if (d.content) for (const l of ['en', 'hi']) if (d.content[l]) d.content[l] = (await import('../utils/helpers.js')).cleanHtml(d.content[l]); } });
const menuItem = z.object({ label: bi, url: z.string(), newTab: z.boolean().optional(), children: z.array(z.object({ label: bi, url: z.string(), newTab: z.boolean().optional() })).optional() });
crud('menus', Menu, { perm: 'menu:manage', sort: 'key', create: z.object({ key: z.string().min(1), items: z.array(menuItem) }), update: z.object({ items: z.array(menuItem) }) });
crud('newsletters', Newsletter, { perm: 'newsletter:manage', create: z.object({ subject: bi, body: bi }), update: z.object({ subject: bi.optional(), body: bi.optional() }), hook: (d, req) => { d.createdBy = req.user._id; } });

// Newsletter send (queues to active subscribers; plug an ESP in sendMail)
r.post('/newsletters/:id/send', requirePerm('newsletter:manage'), asyncHandler(async (req, res) => {
  const n = await Newsletter.findById(req.params.id); if (!n) throw new HttpError(404, 'Not found'); if (n.status === 'sent') throw new HttpError(409, 'Already sent');
  const count = await Subscriber.countDocuments({ status: 'active' }); n.status = 'sent'; n.sentAt = new Date(); n.recipients = count; await n.save(); logActivity(req, 'newsletter.send', 'Newsletter', n._id, { count }); ok(res, { recipients: count, note: 'Marked as sent. Connect an email provider (SMTP/SES/SendGrid) to deliver.' });
}));
r.get('/subscribers', requirePerm('newsletter:manage'), asyncHandler(async (req, res) => { const { page, limit, skip } = paginate({ limit: 50, ...req.query }); const [items, total] = await Promise.all([Subscriber.find().sort('-createdAt').skip(skip).limit(limit), Subscriber.countDocuments()]); ok(res, { items, total, page, pages: Math.ceil(total / limit) }); }));
r.delete('/subscribers/:id', requirePerm('newsletter:manage'), asyncHandler(async (req, res) => { await Subscriber.deleteOne({ _id: req.params.id }); ok(res); }));

// Comments moderation -------------------------------------------------------
r.get('/comments', requirePerm('comment:moderate'), asyncHandler(async (req, res) => { const { page, limit, skip } = paginate({ limit: 30, ...req.query }); const q = req.query.status ? { status: req.query.status } : {}; const [items, total] = await Promise.all([Comment.find(q).sort('-createdAt').skip(skip).limit(limit).populate('article', 'translations.en.title translations.en.slug'), Comment.countDocuments(q)]); ok(res, { items, total, page, pages: Math.ceil(total / limit) }); }));
r.patch('/comments/:id', requirePerm('comment:moderate'), validate(z.object({ status: z.enum(['pending', 'approved', 'spam', 'rejected']) })), asyncHandler(async (req, res) => { const c = await Comment.findByIdAndUpdate(req.params.id, { status: req.body.status }, { returnDocument: 'after' }); if (!c) throw new HttpError(404, 'Not found'); logActivity(req, 'comment.' + req.body.status, 'Comment', c._id); ok(res, { item: c }); }));
r.delete('/comments/:id', requirePerm('comment:moderate'), asyncHandler(async (req, res) => { await Comment.deleteOne({ _id: req.params.id }); ok(res); }));

// Users & roles -------------------------------------------------------------
const pwd = z.string().min(8, 'Min 8 characters');
r.get('/users', requirePerm('user:manage'), asyncHandler(async (req, res) => { const q = req.query.q ? { $or: ['name', 'email'].map((f) => ({ [f]: new RegExp(escapeRegex(req.query.q), 'i') })) } : {}; ok(res, { items: await User.find(q).sort('-createdAt').populate('avatar') }); }));
r.post('/users', requirePerm('user:manage'), validate(z.object({ name: z.string().min(1), email: z.string().email(), password: pwd, role: z.string().min(1) })), asyncHandler(async (req, res) => {
  if (req.body.role === 'super_admin' && !req.can('*')) throw new HttpError(403, 'Only a super admin can create super admins');
  if (!(await Role.exists({ name: req.body.role }))) throw new HttpError(422, 'Unknown role'); const u = await User.create(req.body); logActivity(req, 'user.create', 'User', u._id); res.status(201).json({ success: true, item: u });
}));
r.put('/users/:id', requirePerm('user:manage'), validate(z.object({ name: z.string().optional(), email: z.string().email().optional(), password: pwd.optional(), role: z.string().optional(), active: z.boolean().optional() })), asyncHandler(async (req, res) => {
  const u = await User.findById(req.params.id); if (!u) throw new HttpError(404, 'Not found');
  if ((u.role === 'super_admin' || req.body.role === 'super_admin') && !req.can('*')) throw new HttpError(403, 'Only a super admin can modify super admins');
  if (String(u._id) === String(req.user._id) && (req.body.active === false || (req.body.role && req.body.role !== u.role))) throw new HttpError(400, 'You cannot disable or change your own role');
  if (req.body.role && !(await Role.exists({ name: req.body.role }))) throw new HttpError(422, 'Unknown role');
  u.set(req.body); if (req.body.password) u.refreshTokens = []; await u.save(); logActivity(req, 'user.update', 'User', u._id); ok(res, { item: u });
}));
r.delete('/users/:id', requirePerm('user:manage'), asyncHandler(async (req, res) => {
  if (String(req.params.id) === String(req.user._id)) throw new HttpError(400, 'You cannot delete yourself'); const u = await User.findById(req.params.id); if (!u) throw new HttpError(404, 'Not found');
  if (u.role === 'super_admin' && !req.can('*')) throw new HttpError(403, 'Forbidden'); await u.deleteOne(); logActivity(req, 'user.delete', 'User', u._id); ok(res);
}));
r.get('/roles', requirePerm('role:manage', 'user:manage'), asyncHandler(async (_req, res) => ok(res, { items: await Role.find().sort('name'), allPermissions: PERMISSIONS })));
r.put('/roles/:name', requirePerm('role:manage'), validate(z.object({ permissions: z.array(z.enum(PERMISSIONS)), label: z.string().optional() })), asyncHandler(async (req, res) => {
  if (req.params.name === 'super_admin') throw new HttpError(400, 'super_admin is immutable'); const role = await Role.findOneAndUpdate({ name: req.params.name }, { ...req.body, name: req.params.name }, { upsert: true, returnDocument: 'after' }); clearPermCache(); logActivity(req, 'role.update', 'Role', role.name); ok(res, { item: role });
}));
r.delete('/roles/:name', requirePerm('role:manage'), asyncHandler(async (req, res) => {
  const role = await Role.findOne({ name: req.params.name }); if (!role) throw new HttpError(404, 'Not found'); if (role.system) throw new HttpError(400, 'System roles cannot be deleted');
  if (await User.exists({ role: role.name })) throw new HttpError(409, 'Role is assigned to users'); await role.deleteOne(); clearPermCache(); ok(res);
}));

// Settings / global SEO -----------------------------------------------------
const SETTING_PERM = { site: 'settings:manage', seo: 'seo:manage' };
r.get('/settings/:key', asyncHandler(async (req, res) => { const p = SETTING_PERM[req.params.key]; if (!p) throw new HttpError(404, 'Unknown settings group'); if (!req.can(p)) throw new HttpError(403, 'Forbidden'); const s = await Setting.findOne({ key: req.params.key }); ok(res, { value: s?.value || {} }); }));
r.put('/settings/:key', validate(z.object({ value: z.record(z.string(), z.any()) })), asyncHandler(async (req, res) => {
  const p = SETTING_PERM[req.params.key]; if (!p) throw new HttpError(404, 'Unknown settings group'); if (!req.can(p)) throw new HttpError(403, 'Forbidden');
  const s = await Setting.findOneAndUpdate({ key: req.params.key }, { value: req.body.value }, { upsert: true, returnDocument: 'after' }); logActivity(req, 'settings.' + req.params.key, 'Setting', s._id); ok(res, { value: s.value });
}));
r.get('/activity-logs', requirePerm('logs:view'), asyncHandler(async (req, res) => { const { page, limit, skip } = paginate({ limit: 50, ...req.query }); const q = {}; if (req.query.action) q.action = new RegExp('^' + escapeRegex(req.query.action)); if (req.query.user) q.user = req.query.user; const [items, total] = await Promise.all([ActivityLog.find(q).sort('-createdAt').skip(skip).limit(limit).populate('user', 'name email'), ActivityLog.countDocuments(q)]); ok(res, { items, total, page, pages: Math.ceil(total / limit) }); }));

// Dashboard & analytics -----------------------------------------------------
r.get('/stats', asyncHandler(async (req, res) => {
  const by = Object.fromEntries((await Article.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }])).map((x) => [x._id, x.n]));
  const [views, authors, categories, popular, recent, pendingTranslations] = await Promise.all([
    Article.aggregate([{ $group: { _id: null, v: { $sum: '$views' } } }]), Author.countDocuments(), Category.countDocuments(),
    Article.find({ status: 'published' }).sort('-views').limit(5).select('translations.en.title translations.en.slug views publishedAt'),
    Article.find().sort('-updatedAt').limit(8).select('translations.en.title status updatedAt createdBy').populate('createdBy', 'name'),
    Article.countDocuments({ 'translations.hi.reviewStatus': 'pending' })]);
  ok(res, { stats: { total: Object.values(by).reduce((a, b) => a + b, 0), published: by.published || 0, draft: by.draft || 0, pendingReview: by.pending_review || 0, scheduled: by.scheduled || 0, approved: by.approved || 0, archived: by.archived || 0, totalViews: views[0]?.v || 0, authors, categories, pendingTranslations }, popular, recent });
}));
r.get('/analytics', requirePerm('analytics:view'), asyncHandler(async (_req, res) => {
  const d = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
  const [daily, monthly, cats, top] = await Promise.all([
    DailyView.aggregate([{ $match: { date: { $gte: d(29) } } }, { $group: { _id: '$date', views: { $sum: '$count' } } }, { $sort: { _id: 1 } }]),
    DailyView.aggregate([{ $match: { date: { $gte: d(364) } } }, { $group: { _id: '$date', views: { $sum: '$count' } } }, { $sort: { _id: 1 } }]),
    DailyView.aggregate([{ $match: { date: { $gte: d(29) } } }, { $group: { _id: '$category', views: { $sum: '$count' } } }, { $sort: { views: -1 } }]),
    DailyView.aggregate([{ $match: { date: { $gte: d(29) } } }, { $group: { _id: '$article', views: { $sum: '$count' } } }, { $sort: { views: -1 } }, { $limit: 10 }]),
  ]);
  const [cdocs, adocs] = await Promise.all([Category.find({ _id: { $in: cats.map((c) => c._id).filter(Boolean) } }).select('name'), Article.find({ _id: { $in: top.map((t) => t._id) } }).select('translations.en.title')]);
  const cname = Object.fromEntries(cdocs.map((c) => [String(c._id), c.name.en])); const aname = Object.fromEntries(adocs.map((x) => [String(x._id), x.translations.en.title]));
  const fill = Array.from({ length: 30 }, (_, i) => d(29 - i)).map((date) => ({ date, views: daily.find((x) => x._id === date)?.views || 0 }));
  ok(res, { daily: fill, monthly: Object.entries(monthly.reduce((o, m) => { const k = m._id.slice(0, 7); o[k] = (o[k] || 0) + m.views; return o; }, {})).map(([month, views]) => ({ month, views })), categories: cats.map((c) => ({ name: cname[String(c._id)] || 'Uncategorised', views: c.views })), topArticles: top.map((t) => ({ id: t._id, title: aname[String(t._id)] || '(deleted)', views: t.views })) });
}));
r.get('/search', asyncHandler(async (req, res) => {
  const q = String(req.query.q || '').trim(); if (q.length < 2) return ok(res, { articles: [], users: [] }); const rx = new RegExp(escapeRegex(q), 'i');
  const [articles, users] = await Promise.all([Article.find({ $or: [{ 'translations.en.title': rx }, { 'translations.hi.title': rx }] }).limit(6).select('translations.en.title status'), req.can('user:manage') ? User.find({ $or: [{ name: rx }, { email: rx }] }).limit(4) : []]); ok(res, { articles, users });
}));
export default r;
