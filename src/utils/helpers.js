import slugifyLib from 'slugify';
import sanitizeHtml from 'sanitize-html';
export const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
export class HttpError extends Error { constructor(status, message, details) { super(message); this.status = status; this.details = details; } }
export const LANGS = ['en', 'hi'];
export const pickLang = (l) => (LANGS.includes(l) ? l : 'en');
export function slugify(text = '') {
  const s = String(text).trim().toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s-]/gu, '').replace(/\s+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
  return /^[\x00-\x7F]*$/.test(s) ? slugifyLib(s, { lower: true, strict: true }) : s;
}
export async function uniqueSlug(Model, path, base, excludeId) {
  let slug = base || 'untitled', i = 1;
  while (await Model.exists({ [path]: slug, ...(excludeId ? { _id: { $ne: excludeId } } : {}) })) slug = `${base}-${++i}`;
  return slug;
}
export const stripHtml = (h = '') => String(h).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
export const readingTime = (html = '') => Math.max(1, Math.ceil(stripHtml(html).split(/\s+/).filter(Boolean).length / 200));
export function cleanHtml(html = '') {
  return sanitizeHtml(html, {
    allowedTags: [...sanitizeHtml.defaults.allowedTags, 'img', 'figure', 'figcaption', 'h1', 'h2', 'h3', 'u', 's', 'iframe', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'hr', 'video', 'source'],
    allowedAttributes: {
      '*': ['class', 'style', 'data-*'], a: ['href', 'target', 'rel', 'title'],
      img: ['src', 'srcset', 'alt', 'title', 'width', 'height', 'loading'],
      iframe: ['src', 'width', 'height', 'allowfullscreen', 'frameborder', 'allow', 'title'],
      video: ['src', 'controls', 'poster', 'width', 'height'], source: ['src', 'type'], td: ['colspan', 'rowspan'], th: ['colspan', 'rowspan'],
    },
    allowedStyles: { '*': { 'text-align': [/^(left|right|center|justify)$/] } },
    allowedIframeHostnames: ['www.youtube.com', 'www.youtube-nocookie.com', 'player.vimeo.com'],
    transformTags: { a: (t, a) => ({ tagName: 'a', attribs: { ...a, rel: 'noopener noreferrer' } }) },
  });
}
export const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const paginate = (q) => {
  const page = Math.max(1, parseInt(q.page) || 1); const limit = Math.min(100, Math.max(1, parseInt(q.limit) || 12));
  return { page, limit, skip: (page - 1) * limit };
};


// Advertisement markup is intentionally more restrictive than article HTML.
// It must never accept scripts, iframes, event handlers, forms, or arbitrary CSS.
export function cleanAdHtml(html = '') {
  return sanitizeHtml(String(html), {
    allowedTags: ['div', 'span', 'p', 'a', 'img', 'strong', 'b', 'em', 'i', 'small', 'br', 'ul', 'ol', 'li'],
    allowedAttributes: {
      '*': ['class'],
      a: ['href', 'title', 'target', 'rel'],
      img: ['src', 'alt', 'title', 'width', 'height', 'loading'],
    },
    allowedSchemes: ['http', 'https', 'mailto'],
    allowedSchemesByTag: { img: ['http', 'https'] },
    allowProtocolRelative: false,
    transformTags: {
      a: (_tag, attrs) => ({
        tagName: 'a',
        attribs: {
          ...attrs,
          ...(attrs.target === '_blank' ? { rel: 'noopener noreferrer sponsored' } : {}),
        },
      }),
    },
  });
}
