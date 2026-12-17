import { cleanHtml } from './helpers.js';
import { env } from '../config/env.js';
import { deliveryUrl } from '../config/cloudinary.js';
export const L = (obj, lang) => (obj ? obj[lang] || '' : '');
export const imgOut = (m, over = {}, lang = 'en') => {
  if (!m || !m.public_id) return null;
  const u = (w, h) => (m.external ? m.secure_url : deliveryUrl(m.public_id, m.resource_type, { w, h }) || m.secure_url);
  const og = m.external ? m.secure_url : deliveryUrl(m.public_id, m.resource_type, { w: 1200, h: 630 }) || m.secure_url;
  const seedKind = String(m.folder || '').startsWith('seed/') ? String(m.folder).slice(5) : '';
  const fallback = seedKind && m.originalName ? `${env.apiPublicUrl}/static/${seedKind}/${encodeURIComponent(m.originalName)}` : undefined;
  return {
    id: m._id, url: m.secure_url, width: m.width, height: m.height,
    srcSet: m.external ? `${m.secure_url} ${m.width || 1280}w` : [480, 800, 1280, 1920].map((w) => `${u(w)} ${w}w`).join(', '),
    thumb: u(320, 200), md: u(800), lg: u(1280), og,
    ogWidth: m.external ? m.width : (og ? 1200 : m.width),
    ogHeight: m.external ? m.height : (og ? 630 : m.height),
    fallback,
    alt: over.alt?.[lang] || m.alt?.[lang] || m.alt?.en || '', caption: over.caption?.[lang] || m.caption?.[lang] || m.caption?.en || '',
    credit: over.credit || m.credit || '', focal: over.focal || m.focal,
  };
};
export const urlFor = (lang, path) => `${env.siteUrl}/${lang}${path}`;
export const catOut = (c, lang) => c && c.slug ? ({ id: c._id, slug: c.slug, name: c.name?.[lang] || c.name?.en || '', description: c.description?.[lang] || '', image: imgOut(c.image) }) : null;
export const authorOut = (a, lang) => a && a.slug ? ({ id: a._id, slug: a.slug, name: a.name?.[lang] || a.name?.en || '', designation: a.designation?.[lang] || '', bio: a.bio?.[lang] || '', photo: imgOut(a.photo), social: a.social || {} }) : null;
// Public article: only content of the requested language.
export function articleOut(a, lang, { full = false } = {}) {
  const t = a.translations?.[lang] || {};
  const other = lang === 'en' ? 'hi' : 'en';
  const has = (l) => isLangAvailable(a, l);
  const slugOf = (l) => a.translations?.[l]?.slug || a.translations?.en?.slug;
  const o = {
    id: a._id, lang, slug: t.slug, title: t.title, subtitle: t.subtitle, excerpt: t.excerpt,
    category: catOut(a.category, lang), tags: a.tags, author: authorOut(a.author, lang), coAuthors: (a.coAuthors || []).map((x) => authorOut(x, lang)).filter(Boolean),
    image: imgOut(a.featuredImage, a.image, lang), flags: a.flags || {}, publishedAt: a.publishedAt, updatedAt: a.updatedAt,
    readingTime: a.readingTime?.[lang] || 1, views: a.views,
    availableLangs: ['en', 'hi'].filter(has),
    alternates: { [lang]: urlFor(lang, `/news/${slugOf(lang)}`), ...(has(other) ? { [other]: urlFor(other, `/news/${slugOf(other)}`) } : {}) },
  };
  if (full) o.content = cleanHtml(t.content || '');
  return o;
}
export function isLangAvailable(a, l) {
  const t = a.translations?.[l]; if (!t || !t.title || !t.content) return false;
  return l === 'en' ? true : t.reviewStatus === 'reviewed';
}
// Mongo filter: published, not in future, and language available.
export const visibleQuery = (lang) => ({
  status: 'published', publishedAt: { $lte: new Date() },
  [`translations.${lang}.title`]: { $nin: ['', null] }, [`translations.${lang}.content`]: { $nin: ['', null] },
  ...(lang === 'hi' ? { 'translations.hi.reviewStatus': 'reviewed' } : {}),
});
export const ARTICLE_POPULATE = [
  { path: 'category', populate: 'image' }, { path: 'author', populate: 'photo' }, { path: 'coAuthors', populate: 'photo' }, { path: 'featuredImage' }, { path: 'seo.ogImage' },
];
