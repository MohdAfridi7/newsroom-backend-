import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import mongoose from 'mongoose';
import { z } from 'zod';
import { env } from '../config/env.js';
import Article from '../models/Article.js';
import { Category, Author } from '../models/Taxonomy.js';
import { Page, Menu, BreakingNews, Comment, Advertisement, Subscriber, DailyView } from '../models/misc.js';
import { asyncHandler, HttpError, pickLang, paginate, escapeRegex, cleanAdHtml } from '../utils/helpers.js';
import { isLangAvailable, articleOut, catOut, authorOut, visibleQuery, ARTICLE_POPULATE, imgOut } from '../utils/serialize.js';
import { getSettings, articleSeo, categorySeo, authorSeo, pageSeo, homeSeo } from '../utils/seo.js';
import { validate } from '../middleware/misc.js';

const r = Router();
const lang = (req) => pickLang(req.query.lang);
const list = (q, l) => Article.find({ ...visibleQuery(l), ...q }).populate(ARTICLE_POPULATE).select('-translations.en.content -translations.hi.content');
const outs = (arr, l) => arr.map((a) => articleOut(a, l));
const today = () => new Date().toISOString().slice(0, 10);
const ok = (res, data) => res.json({ success: true, ...data });
const routeLimiter = (windowMs, limit, message) => rateLimit({
  windowMs, limit, standardHeaders: true, legacyHeaders: false, message: { success: false, message },
  skip: () => env.nodeEnv === 'test',
});
const commentLimiter = routeLimiter(15 * 60 * 1000, 5, 'Too many comments. Please try again later.');
const newsletterLimiter = routeLimiter(60 * 60 * 1000, 5, 'Too many subscription attempts. Please try again later.');
const viewLimiter = routeLimiter(60 * 1000, 60, 'Too many view requests.');
const validDate = (value, name, endOfDay = false) => {
  if (!value) return null;
  if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(String(value))) throw new HttpError(400, `Invalid ${name} date; expected YYYY-MM-DD`);
  const d = new Date(`${value}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== value) throw new HttpError(400, `Invalid ${name} date`);
  return d;
};

r.get('/settings', asyncHandler(async (req, res) => { const s = await getSettings(); ok(res, { site: s.site || {}, seo: { defaultOgImage: s.seo?.defaultOgImage } }); }));
r.get('/menus', asyncHandler(async (_req, res) => { ok(res, { menus: Object.fromEntries((await Menu.find().lean()).map((m) => [m.key, m.items])) }); }));
r.get('/authors', asyncHandler(async (req, res) => {
  const l = lang(req);
  const authors = await Author.find({ active: true }).sort('slug').limit(500).populate(['photo', 'seo.en.ogImage', 'seo.hi.ogImage']).lean();
  ok(res, { authors: authors.map((author) => authorOut(author, l)) });
}));
r.get('/pages', asyncHandler(async (_req, res) => {
  const pages = await Page.find({ status: 'published' }).sort('slug').limit(500).select('slug title updatedAt').lean();
  ok(res, { pages });
}));
r.get('/categories', asyncHandler(async (req, res) => {
  const l = lang(req); const cats = await Category.find({ active: true }).sort('order').populate('image'); ok(res, { categories: cats.map((c) => ({ ...catOut(c, l), parent: c.parent, showOnHome: c.showOnHome })) });
}));
r.get('/breaking', asyncHandler(async (req, res) => {
  const l = lang(req); const now = new Date();
  const items = await BreakingNews.find({ active: true, $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }] }).sort('-priority -createdAt').limit(10).populate('article', 'translations.en.slug translations.hi.slug');
  ok(res, { items: items.filter((b) => b.text?.[l]).map((b) => ({ id: b._id, text: b.text[l], url: b.url || (b.article ? `/${l}/news/${b.article.translations[l]?.slug || b.article.translations.en.slug}` : null) })) });
}));
r.get('/ads', asyncHandler(async (req, res) => {
  const now = new Date(); const q = { active: true, $and: [{ $or: [{ startsAt: null }, { startsAt: { $lte: now } }] }, { $or: [{ endsAt: null }, { endsAt: { $gte: now } }] }] };
  if (req.query.placement) q.placement = req.query.placement;
  const ads = await Advertisement.find(q).populate('image'); ok(res, { ads: ads.map((a) => ({ id: a._id, placement: a.placement, url: a.url, alt: a.altText, html: a.html ? cleanAdHtml(a.html) : '', image: imgOut(a.image) })) });
}));
r.post('/ads/:id/click', asyncHandler(async (req, res) => { await Advertisement.updateOne({ _id: req.params.id }, { $inc: { clicks: 1 } }); ok(res, {}); }));

r.get('/home', asyncHandler(async (req, res) => {
  const l = lang(req); const settings = await getSettings();
  const cats = await Category.find({ active: true, showOnHome: true }).sort('order').populate('image');
  const flag = (f, n) => list({ [`flags.${f}`]: true }, l).sort('-publishedAt').limit(n);
  const [featured, editorsPick, trending, latest, mostRead, opinion] = await Promise.all([
    flag('featured', 7), flag('editorsPick', 5), flag('trending', 6), list({}, l).sort('-publishedAt').limit(12),
    list({ publishedAt: { $gte: new Date(Date.now() - 7 * 864e5), $lte: new Date() } }, l).sort('-views').limit(8), flag('opinion', 4),
  ]);
  const sections = await Promise.all(cats.map(async (c) => ({ category: catOut(c, l), articles: outs(await list({ $or: [{ category: c._id }, { categories: c._id }] }, l).sort('-publishedAt').limit(5), l) })));
  ok(res, { seo: homeSeo(l, settings), featured: outs(featured, l), editorsPicks: outs(editorsPick, l), trending: outs(trending, l), latest: outs(latest, l), mostRead: outs(mostRead, l), opinion: outs(opinion, l), sections: sections.filter((s) => s.articles.length) });
}));


/* ---------------- HOME HERO API ---------------- */

r.get('/home/hero', asyncHandler(async (req, res) => {
  const l = lang(req);

  const flag = (f, n) =>
    list({ [`flags.${f}`]: true }, l)
      .sort('-publishedAt')
      .limit(n);

  const [settings, featured, latest] = await Promise.all([
    getSettings(),
    flag('featured', 7),
    list({}, l).sort('-publishedAt').limit(12),
  ]);

  ok(res, {
    seo: homeSeo(l, settings),
    featured: outs(featured, l),
    latest: outs(latest, l),
  });
}));

/* ---------------- HOME FEED API ---------------- */

r.get('/home/feed', asyncHandler(async (req, res) => {
  const l = lang(req);

  const flag = (f, n) =>
    list({ [`flags.${f}`]: true }, l)
      .sort('-publishedAt')
      .limit(n);

  const [editorsPick, trending, mostRead, opinion] = await Promise.all([
    flag('editorsPick', 5),
    flag('trending', 6),
    list({
      publishedAt: {
        $gte: new Date(Date.now() - 7 * 864e5),
        $lte: new Date(),
      },
    }, l).sort('-views').limit(8),
    flag('opinion', 4),
  ]);

  ok(res, {
    editorsPicks: outs(editorsPick, l),
    trending: outs(trending, l),
    mostRead: outs(mostRead, l),
    opinion: outs(opinion, l),
  });
}));

/* ---------------- HOME CATEGORY SECTIONS API ---------------- */

r.get('/home/sections', asyncHandler(async (req, res) => {
  const l = lang(req);

  const cats = await Category.find({
    active: true,
    showOnHome: true,
  })
    .sort('order')
    .populate('image');

  const sections = await Promise.all(
    cats.map(async (c) => ({
      category: catOut(c, l),
      articles: outs(
        await list({
          $or: [
            { category: c._id },
            { categories: c._id },
          ],
        }, l)
          .sort('-publishedAt')
          .limit(5),
        l
      ),
    }))
  );

  ok(res, {
    sections: sections.filter((s) => s.articles.length),
  });
}));


r.get('/articles', asyncHandler(async (req, res) => {
  const l = lang(req); const { page, limit, skip } = paginate(req.query); const q = {};
  if (req.query.category) { const c = await Category.findOne({ slug: req.query.category }); (q.$and ||= []).push(c ? { $or: [{ category: c._id }, { categories: c._id }] } : { _id: null }); }
  if (req.query.tag) q.tags = req.query.tag;
  if (req.query.author) { const a = await Author.findOne({ slug: req.query.author }); (q.$and ||= []).push(a ? { $or: [{ author: a._id }, { coAuthors: a._id }] } : { _id: null }); }
  if (req.query.flag && /^(breaking|featured|editorsPick|trending|exclusive|sponsored|opinion)$/.test(req.query.flag)) q[`flags.${req.query.flag}`] = true;
  const sort = req.query.sort === 'views' ? '-views' : '-publishedAt';
  const [items, total] = await Promise.all([list(q, l).sort(sort).skip(skip).limit(limit), Article.countDocuments({ ...visibleQuery(l), ...q })]);
  ok(res, { items: outs(items, l), page, pages: Math.ceil(total / limit), total });
}));

r.get('/articles/:slug', asyncHandler(async (req, res) => {
  const l = lang(req); const { slug } = req.params;
  let a = await Article.findOne({ ...visibleQuery(l), [`translations.${l}.slug`]: slug }).populate(ARTICLE_POPULATE);
  if (!a) {
    // exists in another language? tell the client translation is unavailable (never serve wrong-language text)
    const other = await Article.findOne({ status: 'published', publishedAt: { $lte: new Date() }, $or: [{ 'translations.en.slug': slug }, { 'translations.hi.slug': slug }] }).populate(ARTICLE_POPULATE);
    if (!other) throw new HttpError(404, 'Article not found');
    const avail = ['en', 'hi'].filter((x) => isLangAvailable(other, x));
    return res.status(404).json({ success: false, code: 'TRANSLATION_UNAVAILABLE', message: `This article is not available in ${l === 'hi' ? 'Hindi' : 'English'}`, availableLangs: avail, alternates: Object.fromEntries(avail.map((x) => [x, `/${x}/news/${other.translations[x].slug || other.translations.en.slug}`])) });
  }
  const out = articleOut(a, l, { full: true }); const settings = await getSettings();
  const catIds = [a.category?._id, ...(a.categories || [])].filter(Boolean);
  const [related, prev, next] = await Promise.all([
    list({ _id: { $ne: a._id }, $or: [{ category: { $in: catIds } }, { tags: { $in: a.tags || [] } }] }, l).sort('-publishedAt').limit(6),
    list({ publishedAt: { $lt: a.publishedAt } }, l).sort('-publishedAt').limit(1),
    list({ publishedAt: { $gt: a.publishedAt, $lte: new Date() } }, l).sort('publishedAt').limit(1),
  ]);
  ok(res, { article: out, seo: articleSeo(a, l, settings, out), related: outs(related, l), prev: prev[0] ? articleOut(prev[0], l) : null, next: next[0] ? articleOut(next[0], l) : null });
}));
r.post('/articles/:id/view', viewLimiter, asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Invalid id');
  const a = await Article.findOneAndUpdate({ _id: req.params.id, status: 'published', publishedAt: { $lte: new Date() } }, { $inc: { views: 1 } }, {});
  if (a) await DailyView.updateOne({ date: today(), article: a._id }, { $inc: { count: 1 }, $setOnInsert: { category: a.category } }, { upsert: true });
  ok(res, {});
}));

r.get('/categories/:slug', asyncHandler(async (req, res) => {
  const l = lang(req); const c = await Category.findOne({ slug: req.params.slug, active: true }).populate(['image', 'seo.en.ogImage', 'seo.hi.ogImage']);
  if (!c) throw new HttpError(404, 'Category not found'); const settings = await getSettings();
  const q = { $or: [{ category: c._id }, { categories: c._id }] };
  const [featured, mostRead, related] = await Promise.all([list({ ...q, 'flags.featured': true }, l).sort('-publishedAt').limit(1), list(q, l).sort('-views').limit(5), Category.find({ active: true, _id: { $ne: c._id } }).sort('order').limit(8).populate('image')]);
  ok(res, { category: catOut(c, l), seo: categorySeo(c, l, settings), featured: featured[0] ? articleOut(featured[0], l) : null, mostRead: outs(mostRead, l), relatedCategories: related.map((x) => catOut(x, l)) });
}));
r.get('/authors/:slug', asyncHandler(async (req, res) => {
  const l = lang(req); const a = await Author.findOne({ slug: req.params.slug, active: true }).populate(['photo', 'seo.en.ogImage', 'seo.hi.ogImage']);
  if (!a) throw new HttpError(404, 'Author not found'); ok(res, { author: authorOut(a, l), seo: authorSeo(a, l, await getSettings()) });
}));
r.get('/pages/:slug', asyncHandler(async (req, res) => {
  const l = lang(req); const p = await Page.findOne({ slug: req.params.slug, status: 'published' });
  if (!p) throw new HttpError(404, 'Page not found'); const body = p.content?.[l];
  ok(res, { page: { slug: p.slug, title: p.title?.[l] || p.title?.en, content: body || '', translationAvailable: !!body }, seo: pageSeo(p, l, await getSettings()) });
}));

r.get('/search', asyncHandler(async (req, res) => {
  const l = lang(req); const { page, limit, skip } = paginate(req.query); const term = String(req.query.q || '').trim().slice(0, 100);
  if (!term) return ok(res, { items: [], total: 0, page, pages: 0 });
  const q = { ...visibleQuery(l), $text: { $search: term } };
  if (req.query.category) { const c = await Category.findOne({ slug: req.query.category }); (q.$and ||= []).push(c ? { $or: [{ category: c._id }, { categories: c._id }] } : { _id: null }); }
  if (req.query.from || req.query.to) {
    const from = validDate(req.query.from, 'from'); const to = req.query.to ? validDate(req.query.to, 'to', true) : new Date();
    if (from && to && from > to) throw new HttpError(400, 'The from date must be before the to date');
    q.publishedAt = { ...(from ? { $gte: from } : {}), $lte: to };
  }
  let items = [], total = 0;
  try {
    [items, total] = await Promise.all([Article.find(q, { score: { $meta: 'textScore' } }).populate(ARTICLE_POPULATE).select('-translations.en.content -translations.hi.content').sort({ score: { $meta: 'textScore' } }).skip(skip).limit(limit), Article.countDocuments(q)]);
  } catch { /* fall through to regex */ }
  if (!total) { // partial / Devanagari fallback
    const rx = new RegExp(escapeRegex(term), 'i'); delete q.$text; (q.$and ||= []).push({ $or: [{ [`translations.${l}.title`]: rx }, { [`translations.${l}.excerpt`]: rx }, { tags: rx }] });
    [items, total] = await Promise.all([list({ ...q }, l).sort('-publishedAt').skip(skip).limit(limit), Article.countDocuments({ ...visibleQuery(l), ...q })]);
  }
  ok(res, { items: outs(items, l), total, page, pages: Math.ceil(total / limit) });
}));
r.get('/search/suggest', asyncHandler(async (req, res) => {
  const l = lang(req); const term = String(req.query.q || '').trim().slice(0, 50); if (term.length < 2) return ok(res, { suggestions: [] });
  const rx = new RegExp('^' + escapeRegex(term), 'i'); const rx2 = new RegExp(escapeRegex(term), 'i');
  const items = await Article.find({ ...visibleQuery(l), [`translations.${l}.title`]: rx2 }).sort('-publishedAt').limit(6).select(`translations.${l}.title translations.${l}.slug`);
  const tags = await Article.distinct('tags', { ...visibleQuery(l), tags: rx });
  ok(res, { suggestions: [...tags.slice(0, 3).map((t) => ({ type: 'tag', text: t })), ...items.map((a) => ({ type: 'article', text: a.translations[l].title, slug: a.translations[l].slug }))] });
}));

r.post('/newsletter/subscribe', newsletterLimiter, validate(z.object({ email: z.string().email(), lang: z.enum(['en', 'hi']).default('en') })), asyncHandler(async (req, res) => {
  await Subscriber.findOneAndUpdate({ email: req.body.email.toLowerCase() }, { status: 'active', lang: req.body.lang }, { upsert: true });
  ok(res, { message: 'Subscribed' });
}));
r.get('/articles/:id/comments', asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Invalid id');
  if (!(await Article.exists({ _id: req.params.id, status: 'published', publishedAt: { $lte: new Date() } }))) throw new HttpError(404, 'Article not found');
  ok(res, { comments: (await Comment.find({ article: req.params.id, status: 'approved' }).sort('-createdAt').limit(100)).map((c) => ({ id: c._id, name: c.name, body: c.body, createdAt: c.createdAt })) });
}));
r.post('/articles/:id/comments', commentLimiter, validate(z.object({ name: z.string().min(1).max(80), email: z.string().email(), body: z.string().min(2).max(2000) })), asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Invalid id');
  if (!(await Article.exists({ _id: req.params.id, status: 'published', publishedAt: { $lte: new Date() } }))) throw new HttpError(404, 'Article not found');
  await Comment.create({ ...req.body, article: req.params.id }); ok(res, { message: 'Comment submitted for moderation' });
}));

// ---- Machine-readable: sitemap + robots ----
export const seoRouter = Router();
seoRouter.get('/sitemap.xml', asyncHandler(async (_req, res) => {
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const entries = [];
  const add = (paths, lastmod) => {
    const langs = Object.keys(paths); const loc = (l) => esc(`${env.siteUrl}/${l}${paths[l]}`);
    const alts = [...langs.map((x) => [x, loc(x)]), ['x-default', loc(paths.en ? 'en' : langs[0])]].map(([x, h]) => `<xhtml:link rel="alternate" hreflang="${x}" href="${h}"/>`).join('');
    const mod = lastmod ? `<lastmod>${new Date(lastmod).toISOString()}</lastmod>` : '';
    langs.forEach((l) => entries.push(`<url><loc>${loc(l)}</loc>${mod}${alts}</url>`));
  };
  const settings = await getSettings();
  if (!settings.seo?.noindex) add({ en: '', hi: '' });
  (await Category.find({ active: true }).lean()).forEach((c) => {
    const paths = {};
    if (!c.seo?.en?.noindex) paths.en = `/category/${c.slug}`;
    if (!c.seo?.hi?.noindex) paths.hi = `/category/${c.slug}`;
    if (Object.keys(paths).length) add(paths, c.updatedAt);
  });
  (await Page.find({ status: 'published' }).lean()).forEach((p) => {
    const paths = {};
    if (!p.seo?.en?.noindex) paths.en = `/page/${p.slug}`;
    if (!p.seo?.hi?.noindex) paths.hi = `/page/${p.slug}`;
    if (Object.keys(paths).length) add(paths, p.updatedAt);
  });
  (await Author.find({ active: true }).lean()).forEach((a) => {
    const paths = {};
    if (!a.seo?.en?.noindex) paths.en = `/author/${a.slug}`;
    if (!a.seo?.hi?.noindex) paths.hi = `/author/${a.slug}`;
    if (Object.keys(paths).length) add(paths, a.updatedAt);
  });
  const arts = await Article.find({ status: 'published', publishedAt: { $lte: new Date() }, 'seo.noindex': { $ne: true } }).select('translations.en translations.hi updatedAt').lean();
  arts.forEach((a) => { const paths = {}; if (a.translations?.en?.title && a.translations?.en?.slug) paths.en = `/news/${a.translations.en.slug}`; if (a.translations?.hi?.title && a.translations?.hi?.slug && a.translations.hi.reviewStatus === 'reviewed') paths.hi = `/news/${a.translations.hi.slug}`; if (Object.keys(paths).length) add(paths, a.updatedAt); });
  res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">${entries.join('')}</urlset>`);
}));
seoRouter.get('/robots.txt', asyncHandler(async (_req, res) => {
  const s = await getSettings(); res.type('text/plain').send(s.seo?.robotsTxt || `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api\n\nSitemap: ${env.siteUrl}/sitemap.xml\n`);
}));
export default r;
