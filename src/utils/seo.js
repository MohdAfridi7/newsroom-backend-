import { env } from '../config/env.js';
import { Setting } from '../models/misc.js';
import { imgOut, urlFor } from './serialize.js';
import { stripHtml } from './helpers.js';

export async function getSettings() {
  const rows = await Setting.find().lean(); const o = {};
  rows.forEach((r) => { o[r.key] = r.value; }); return o;
}
// first candidate that is a populated Media document (ignores bare ObjectIds)
const pick = (...c) => c.find((m) => m && m.public_id);
const cut = (s = '', n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
function base(lang, settings, over) {
  const g = settings.seo || {}; const site = settings.site || {};
  const gt = (k) => g[k]?.[lang] ?? g[k] ?? '';
  const title = over.title || gt('defaultTitle') || site.name?.[lang] || site.name || 'Newsroom';
  const description = over.description || gt('defaultDescription') || '';
  const ogImg = over.ogImage || g.defaultOgImage || null;
  const robots = [over.noindex ?? g.noindex ? 'noindex' : 'index', over.nofollow ?? g.nofollow ? 'nofollow' : 'follow'].join(',');
  return { title, description, robots, ogImage: ogImg, siteName: site.name?.[lang] || site.name || 'Newsroom' };
}
function finish({ lang, settings, path, over, type = 'website', alternates, jsonLd, extra = {} }) {
  const b = base(lang, settings, over);
  const canonical = over.canonical || urlFor(lang, path);
  const hreflang = Object.entries(alternates || { en: urlFor('en', path), hi: urlFor('hi', path) }).map(([l, href]) => ({ lang: l, href }));
  if (hreflang.length) hreflang.push({ lang: 'x-default', href: (alternates || {}).en || hreflang[0].href });
  return {
    title: b.title, description: b.description, canonical, robots: b.robots, hreflang, locale: lang === 'hi' ? 'hi_IN' : 'en_US',
    og: { type, title: over.ogTitle || b.title, description: over.ogDescription || b.description, url: canonical, image: b.ogImage, imageMeta: over.ogImageMeta, siteName: b.siteName, locale: lang === 'hi' ? 'hi_IN' : 'en_US' },
    twitter: { card: b.ogImage ? 'summary_large_image' : 'summary', title: over.ogTitle || b.title, description: over.ogDescription || b.description, image: b.ogImage, site: settings.site?.social?.twitterHandle },
    jsonLd, ...extra,
  };
}
const orgLd = (settings) => ({
  '@type': 'NewsMediaOrganization', name: settings.site?.name?.en || settings.site?.name || 'Newsroom', url: env.siteUrl,
  ...(settings.site?.logo ? { logo: { '@type': 'ImageObject', url: settings.site.logo } } : {}),
  sameAs: Object.values(settings.site?.social || {}).filter((v) => /^https?:/.test(v)),
});
export function articleSeo(a, lang, settings, out) {
  const t = a.translations[lang]; const og = imgOut(pick(a.seo?.ogImage, a.featuredImage), a.image, lang);
  const canonical = t.canonicalUrl || urlFor(lang, `/news/${t.slug}`);
  const over = {
    title: cut(t.seoTitle || t.title, 70), description: cut(t.metaDescription || t.excerpt || stripHtml(t.content), 160), canonical,
    ogTitle: t.ogTitle || t.seoTitle || t.title, ogDescription: t.ogDescription || t.metaDescription || t.excerpt, ogImage: og?.og, ogImageMeta: og && { width: og.ogWidth, height: og.ogHeight, alt: og.alt },
    noindex: a.seo?.noindex, nofollow: a.seo?.nofollow,
  };
  const jsonLd = {
    '@context': 'https://schema.org', '@type': 'NewsArticle', mainEntityOfPage: { '@type': 'WebPage', '@id': canonical },
    headline: cut(t.title, 110), description: over.description, image: og ? [og.og, og.lg].filter(Boolean) : undefined, inLanguage: lang,
    datePublished: a.publishedAt, dateModified: a.updatedAt, articleSection: a.category?.name?.[lang] || a.category?.name?.en, keywords: (a.tags || []).join(', '),
    author: (a.author ? [a.author, ...(a.coAuthors || [])] : []).filter((x) => x?.slug).map((x) => ({ '@type': 'Person', name: x.name?.[lang] || x.name?.en, url: urlFor(lang, `/author/${x.slug}`) })),
    publisher: orgLd(settings), isAccessibleForFree: !a.flags?.sponsored,
  };
  return finish({ lang, settings, path: `/news/${t.slug}`, over, type: 'article', alternates: out.alternates, jsonLd,
    extra: { article: { publishedTime: a.publishedAt, modifiedTime: a.updatedAt, section: jsonLd.articleSection, tags: a.tags } } });
}
export function categorySeo(c, lang, settings) {
  const s = c.seo?.[lang] || {}; const name = c.name?.[lang] || c.name?.en;
  const over = { title: s.title || name, description: s.description || c.description?.[lang], canonical: s.canonical, noindex: s.noindex, nofollow: s.nofollow, ogImage: imgOut(pick(s.ogImage, c.image))?.og };
  return finish({ lang, settings, path: `/category/${c.slug}`, over, jsonLd: { '@context': 'https://schema.org', '@type': 'CollectionPage', name, url: urlFor(lang, `/category/${c.slug}`), inLanguage: lang, isPartOf: orgLd(settings) } });
}
export function authorSeo(a, lang, settings) {
  const s = a.seo?.[lang] || {}; const name = a.name?.[lang] || a.name?.en;
  const over = { title: s.title || name, description: s.description || a.bio?.[lang], canonical: s.canonical, noindex: s.noindex, nofollow: s.nofollow, ogImage: imgOut(pick(s.ogImage, a.photo))?.og };
  return finish({ lang, settings, path: `/author/${a.slug}`, over, type: 'profile', jsonLd: { '@context': 'https://schema.org', '@type': 'Person', name, url: urlFor(lang, `/author/${a.slug}`), jobTitle: a.designation?.[lang], sameAs: Object.values(a.social || {}).filter(Boolean) } });
}
export function pageSeo(p, lang, settings) {
  const s = p.seo?.[lang] || {};
  return finish({ lang, settings, path: `/page/${p.slug}`, over: { title: s.title || p.title?.[lang], description: s.description, canonical: s.canonical, noindex: s.noindex }, jsonLd: { '@context': 'https://schema.org', '@type': 'WebPage', name: p.title?.[lang], url: urlFor(lang, `/page/${p.slug}`), inLanguage: lang } });
}
export function homeSeo(lang, settings) {
  return finish({ lang, settings, path: '', over: {}, jsonLd: { '@context': 'https://schema.org', '@graph': [orgLd(settings), { '@type': 'WebSite', url: env.siteUrl, potentialAction: { '@type': 'SearchAction', target: `${env.siteUrl}/${lang}/search?q={q}`, 'query-input': 'required name=q' } }] } });
}
