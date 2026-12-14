import fs from 'fs';
import { env } from '../config/env.js';
import { connectDB } from '../config/db.js';
import mongoose from 'mongoose';
import User from '../models/User.js';
import Article from '../models/Article.js';
import Media from '../models/Media.js';
import { Category, Author } from '../models/Taxonomy.js';
import { Role, Setting, Page, Menu, BreakingNews, Comment, Advertisement, Subscriber } from '../models/misc.js';
import { DEFAULT_ROLES } from '../config/permissions.js';
import { readingTime } from '../utils/helpers.js';
import { CATEGORIES, AUTHORS, ARTICLES, BODY, NEXT, NEXT_HI, BREAKING, ADS, COMMENTS, PAGES, slugOf } from './seedData.js';

// Real editorial photography sources for the demo stories. These are subject-matched
// documentary/editorial photos, not generated gradient illustrations. Replace with
// properly licensed newsroom photos before commercial publication.
const manifest = JSON.parse(fs.readFileSync(new URL('../../seed-assets/manifest.json', import.meta.url), 'utf8'));
const PHOTO_LIBRARY = {
  national: [
    { url: 'https://resize.indiatvnews.com/en/resize/newbucket/1200_-/2024/12/parliemner-1734240355.webp', credit: 'India TV' },
    { url: 'https://www.ife-montpellier.fr/ressources/images/Sans-titre-2048-x-1536-px-6_8ed1_lg.png', credit: 'IFE Montpellier' },
  ],
  international: [
    { url: 'https://english.ahram.org.eg/Media/News/2022/11/7/41_2022-638034217243998037-399.jpg', credit: 'Ahram Online' },
    { url: 'https://www.rbinternational.com/content/dam/rbi/ho/corporates/our-solutions/export--trade-solutions/eca-financing/buyers-credit-tied-financial-credit.jpg.transform.rbiteaser.jpg', credit: 'RBI International' },
  ],
  politics: [
    { url: 'https://www.hindustantimes.com/ht-img/img/2026/02/09/cropped/16-9/Counting_of_votes_begin_for_Maharashtra_ZP_and_PS_1770622018736_1770622018921.jpg', credit: 'Hindustan Times' },
    { url: 'https://resize.indiatvnews.com/en/resize/newbucket/1200_-/2024/12/parliemner-1734240355.webp', credit: 'India TV' },
  ],
  business: [
    { url: 'https://assets.bbhub.io/professional/sites/10/340549411_1-4-800x533.jpg', credit: 'Bloomberg' },
    { url: 'https://www.rbinternational.com/content/dam/rbi/ho/corporates/our-solutions/export--trade-solutions/eca-financing/buyers-credit-tied-financial-credit.jpg.transform.rbiteaser.jpg', credit: 'RBI International' },
  ],
  technology: [
    { url: 'https://aicertswpcdn.blob.core.windows.net/newsportal/2026/01/engineer-coding-foundation-ai.jpg', credit: 'AI CERTs News' },
    { url: 'https://cdn.prod.website-files.com/688af3c3b556a2c3deb298c0/6967ed68c75ae1f9a5f340c1_AI%20Cluster.webp', credit: 'Hypertec' },
  ],
  science: [
    { url: 'https://images.unsplash.com/photo-1462331940025-496dfbfc7564?auto=format&fit=crop&w=1280&q=85', credit: 'Unsplash' },
    { url: 'https://cdnx.premiumread.com/?f=webp&q=100&t=1.53&url=https%3A%2F%2Fwww.japantimes.co.jp%2Fjapantimes%2Fuploads%2Fimages%2F2026%2F01%2F27%2F519676.jpg', credit: 'The Japan Times' },
  ],
  sports: [
    { url: 'https://static.wixstatic.com/media/325e81_d4d99e1721b94d11a0a937c7e2064617~mv2.jpeg/v1/fill/w_2500%2Ch_1666%2Cal_c/325e81_d4d99e1721b94d11a0a937c7e2064617~mv2.jpeg', credit: 'Leicester Coritanian' },
    { url: 'https://images.unsplash.com/photo-1531415074968-036ba1b575da?auto=format&fit=crop&w=1280&q=85', credit: 'Unsplash' },
    { url: 'https://images.unsplash.com/photo-1522778119026-d647f0596c20?auto=format&fit=crop&w=1280&q=85', credit: 'Unsplash' },
  ],
  entertainment: [
    { url: 'https://c02.purpledshub.com/uploads/sites/66/2024/11/Independent-Days.Filmfest-Karlsruhe.jpg', credit: 'NUSSBAUM.de' },
    { url: 'https://v3-statics.mirrormedia.mg/images/20220120163531-3cfea990a5027aedc07e318e4f5bc1d1-w2400.jpg', credit: 'Mirror Media' },
  ],
  health: [
    { url: 'https://images.unsplash.com/photo-1576091160399-112ba8d25d1d?auto=format&fit=crop&w=1280&q=85', credit: 'Unsplash' },
    { url: 'https://lookdeep.health/images/solutions/solutions_vm.jpg', credit: 'LookDeep Health' },
    { url: 'https://images.unsplash.com/photo-1490645935967-10de6ba17061?auto=format&fit=crop&w=1280&q=85', credit: 'Unsplash' },
  ],
  education: [
    { url: 'https://www.ife-montpellier.fr/ressources/images/Sans-titre-2048-x-1536-px-6_8ed1_lg.png', credit: 'IFE Montpellier' },
  ],
  lifestyle: [
    { url: 'https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?auto=format&fit=crop&w=1280&q=85', credit: 'Unsplash' },
    { url: 'https://images.unsplash.com/photo-1416879595882-3373a0480b5b?auto=format&fit=crop&w=1280&q=85', credit: 'Unsplash' },
    { url: 'https://images.unsplash.com/photo-1528459801416-a9e53bbf4e17?auto=format&fit=crop&w=1280&q=85', credit: 'Unsplash' },
  ],
  opinion: [
    { url: 'https://v3-statics.mirrormedia.mg/images/20220120163531-3cfea990a5027aedc07e318e4f5bc1d1-w2400.jpg', credit: 'Mirror Media' },
  ],
};
const photoFor = (kind, slug, index = 0) => {
  const key = String(slug || '').toLowerCase();
  const byTopic = [
    [/broadband|digital-classroom|universit|scholarship|teacher/, PHOTO_LIBRARY.education[0]],
    [/climate|regional-summit|energy/, PHOTO_LIBRARY.international[0]],
    [/shipping|export|logistics/, PHOTO_LIBRARY.international[1]],
    [/voter|election|funding-rules|assembly/, PHOTO_LIBRARY.politics[0]],
    [/market|inflation/, PHOTO_LIBRARY.business[0]],
    [/startup-funding/, { url: 'https://images.unsplash.com/photo-1556761175-b413da4baf72?auto=format&fit=crop&w=1280&q=85', credit: 'Unsplash' }],
    [/startup|open-source-ai|traffic-systems/, PHOTO_LIBRARY.technology[0]],
    [/chipmakers|data-centre/, PHOTO_LIBRARY.technology[1]],
    [/telescope|galax/, PHOTO_LIBRARY.science[0]],
    [/river-pollution|water-quality/, { url: 'https://images.unsplash.com/photo-1532187863486-abf9dbad1b69?auto=format&fit=crop&w=1280&q=85', credit: 'Unsplash' }],
    [/deep-sea|ocean/, PHOTO_LIBRARY.science[1]],
    [/cricket/, PHOTO_LIBRARY.sports[1]],
    [/football|final/, PHOTO_LIBRARY.sports[2]],
    [/sprinter|athletics/, PHOTO_LIBRARY.sports[0]],
    [/film|festival/, PHOTO_LIBRARY.entertainment[0]],
    [/classical-music/, { url: 'https://images.unsplash.com/photo-1501386761578-eac5c94b800a?auto=format&fit=crop&w=1280&q=85', credit: 'Unsplash' }],
    [/streaming|regional-language/, PHOTO_LIBRARY.entertainment[1]],
    [/walking|study-links/, PHOTO_LIBRARY.health[0]],
    [/hospital|tele-consultation/, PHOTO_LIBRARY.health[1]],
    [/nutrition|lunch-menus/, PHOTO_LIBRARY.health[2]],
    [/slow-travel|hill-town/, PHOTO_LIBRARY.lifestyle[0]],
    [/gardeners|balconies/, PHOTO_LIBRARY.lifestyle[1]],
    [/handloom|artisans/, PHOTO_LIBRARY.lifestyle[2]],
    [/journalism|public-data|policy/, PHOTO_LIBRARY.opinion[0]],
  ];
  const matched = byTopic.find(([pattern]) => pattern.test(key));
  const options = PHOTO_LIBRARY[kind] || PHOTO_LIBRARY.opinion;
  const item = matched?.[1] || options[index % options.length];
  return { ...item, url: item.url };
};
const bi = (en, hi) => ({ en, hi });


function fillMissing(current, defaults) {
  if (Array.isArray(defaults)) {
    return Array.isArray(current) ? current : [...defaults];
  }

  if (defaults && typeof defaults === "object") {
    const existing =
      current && typeof current === "object" && !Array.isArray(current)
        ? current
        : {};

    const result = { ...existing };

    for (const [key, defaultValue] of Object.entries(defaults)) {
      const currentValue = existing[key];

      if (
        currentValue === undefined ||
        currentValue === null ||
        currentValue === ""
      ) {
        result[key] = fillMissing(undefined, defaultValue);
      } else if (defaultValue && typeof defaultValue === "object") {
        result[key] = fillMissing(currentValue, defaultValue);
      }
    }

    return result;
  }

  return current === undefined || current === null || current === ""
    ? defaults
    : current;
}


async function media(kind, name, extra = {}) {
  const e = manifest.find((m) => m.kind === kind && m.name === name) || {};
  const category = kind === 'articles' ? (ARTICLES.find((a) => slugOf(a[2]) === name)?.[0] || 'opinion') : name;
  const photo = kind === 'articles' || kind === 'categories' ? photoFor(category, name, kind === 'articles' ? ARTICLES.findIndex((a) => slugOf(a[2]) === name) : 0) : null;
  const url = photo?.url || `${env.apiPublicUrl}/static/${kind}/${name}.jpg`;
  const data = {
    public_id: `seed/${kind}/${name}`,
    secure_url: url,
    external: true,
    resource_type: 'image',
    format: 'jpg',
    width: e.w || 1280,
    height: e.h || 720,
    folder: `seed/${kind}`,
    originalName: `${name}.jpg`,
    usage: { articles: 'featured', authors: 'author', categories: 'category', ads: 'advertisement' }[kind],
    ...extra,
    ...(photo ? { credit: photo.credit } : {}),
  };
  return Media.findOneAndUpdate({ public_id: data.public_id }, { $set: data }, { upsert: true, returnDocument: 'after' });
}

export async function seed({ articles = true, reset = false } = {}) {
  if (reset) await Promise.all([Article, Media, Category, Author, Advertisement, BreakingNews, Comment, Page, Menu, Setting, Subscriber].map((M) => M.deleteMany({})));
  for (const [name, permissions] of Object.entries(DEFAULT_ROLES)) await Role.updateOne({ name }, { name, label: name.replace('_', ' '), permissions, system: true }, { upsert: true });
  if (!(await User.exists({ email: env.seedEmail }))) await User.create({ name: 'Super Admin', email: env.seedEmail, password: env.seedPassword, role: 'super_admin' });
  const admin = await User.findOne({ email: env.seedEmail });

  // Categories (with image)
  const cats = {};
  for (const [i, [slug, en, hi]] of CATEGORIES.entries()) {
    const img = await media('categories', slug, { alt: bi(`${en} section artwork`, `${hi} खंड चित्र`), credit: 'Newsroom Studio' });
    let c = await Category.findOne({ slug });
    if (!c) c = await Category.create({ slug, name: bi(en, hi), order: i, description: bi(`Latest ${en} news, reports and analysis.`, `${hi} की ताज़ा खबरें, रिपोर्ट और विश्लेषण।`), image: img._id });
    else { c.image = img._id; await c.save(); }
    cats[slug] = c;
  }
  // Authors (with photo)
  const authors = {};
  for (const a of AUTHORS) {
    let au = await Author.findOne({ slug: a.slug });
    const social = { twitter: 'https://x.com/', linkedin: 'https://linkedin.com/' };
    // Seed authors are fictional demo profiles. Use initials instead of assigning
    // unrelated real people's portraits to fictional journalists.
    if (!au) au = await Author.create({ slug: a.slug, name: bi(a.en, a.hi), designation: bi(a.roleEn, a.roleHi), bio: bi(a.bioEn, a.bioHi), photo: null, social, email: `${a.slug}@example.com` });
    else if (au.photo) { au.photo = null; await au.save(); }
    authors[a.slug] = au;
  }
  // Settings (only fills what is blank, never overwrites admin edits)
  const defaults = {
    site: { name: bi('The Newsroom', 'द न्यूज़रूम'), tagline: bi('Independent. Accurate. Global.', 'स्वतंत्र. सटीक. वैश्विक.'), contactEmail: 'news@example.com',
      social: { facebook: 'https://facebook.com/', twitter: 'https://x.com/', instagram: 'https://instagram.com/', youtube: 'https://youtube.com/', linkedin: 'https://linkedin.com/', telegram: 'https://t.me/', whatsapp: 'https://whatsapp.com/channel/', twitterHandle: '@thenewsroom' },
      organization: { legalName: 'The Newsroom Media Pvt. Ltd.', phone: '+91 00000 00000', address: 'Newsroom House, New Delhi, India', founded: '2026' } },
    seo: { defaultTitle: bi('The Newsroom — Breaking News & Analysis', 'द न्यूज़रूम — ताज़ा खबरें और विश्लेषण'), defaultDescription: bi('Trusted reporting on national and world events, in English and Hindi.', 'देश और दुनिया की घटनाओं पर अंग्रेज़ी और हिन्दी में विश्वसनीय रिपोर्टिंग।'), noindex: false, nofollow: false },
  };
  for (const [key, def] of Object.entries(defaults)) { const cur = await Setting.findOne({ key }); await Setting.updateOne({ key }, { key, value: fillMissing(cur?.value, def) }, { upsert: true }); }
  const seoDoc = await Setting.findOne({ key: 'seo' }); if (!seoDoc.value.defaultOgImage) { const m = await media('articles', slugOf(ARTICLES[0][2])); await Setting.updateOne({ key: 'seo' }, { value: { ...seoDoc.value, defaultOgImage: m.secure_url } }); }
  // Pages
  for (const [slug, [t, body]] of Object.entries(PAGES)) {
    const html = (b, last) => `<p>${b}</p><h2>${last ? 'हमसे जुड़ें' : 'Get in touch'}</h2><p>${last ? 'किसी भी प्रश्न के लिए news@example.com पर लिखें।' : 'For any questions, write to news@example.com.'}</p>`;
    await Page.updateOne({ slug }, { $setOnInsert: { slug, title: bi(t.en, t.hi), content: bi(html(body.en, false), html(body.hi, true)), status: 'published' } }, { upsert: true });
  }
  // Menus
  const label = (s) => { const c = CATEGORIES.find((x) => x[0] === s); if (c) return bi(c[1], c[2]); const p = PAGES[s]; return bi(p[0].en, p[0].hi); };
  const menus = { header: CATEGORIES.slice(0, 9).map(([s]) => [s, `/category/${s}`]), footer: ['about', 'contact', 'editorial-policy', 'corrections-policy', 'careers', 'advertise'].map((s) => [s, `/page/${s}`]), 'footer-legal': ['privacy-policy', 'terms', 'disclaimer'].map((s) => [s, `/page/${s}`]) };
  for (const [key, list] of Object.entries(menus)) { const cur = await Menu.findOne({ key }); if (!cur || (key === 'footer' && cur.items.length === 9)) await Menu.updateOne({ key }, { key, items: list.map(([s, url]) => ({ label: label(s), url })) }, { upsert: true }); }

  if (articles) {
    const perCat = {}; const made = [];
    for (const [i, [cat, au, en, hi, exEn, exHi, tags]] of ARTICLES.entries()) {
      const slug = slugOf(en); const j = (perCat[cat] = (perCat[cat] ?? -1) + 1); const img = await media('articles', slug, { alt: bi(en, hi), caption: bi('Editorial photograph', 'संपादकीय फोटो'), credit: 'Source credited in image metadata' });
      const b = BODY[cat];
      const inline = (alt, cap) => `<figure><img src="${img.secure_url}" alt="${alt}" loading="lazy"><figcaption>${cap}</figcaption></figure>`;
      const contentEn = `<p>${exEn}</p>${inline(en, `Editorial photograph. Image: ${img.credit || 'Source credited in image metadata'}`)}<h2>${NEXT[1]}</h2><p>${b[0]}</p><blockquote>${b[2]}</blockquote><h2>${NEXT[0]}</h2><p>${NEXT[3]}</p><p>${NEXT[2]}</p>`;
      const contentHi = `<p>${exHi}</p>${inline(hi, `संपादकीय फोटो। स्रोत: ${img.credit || 'चित्र मेटाडेटा में श्रेय'}`)}<h2>${NEXT_HI[1]}</h2><p>${b[1]}</p><blockquote>${b[3]}</blockquote><h2>${NEXT_HI[0]}</h2><p>${NEXT_HI[3]}</p><p>${NEXT_HI[2]}</p>`;
      const flags = { breaking: i === 0, featured: j === 0 && ['national', 'international', 'politics', 'business', 'technology', 'science', 'sports'].includes(cat), editorsPick: j === 1 && !['opinion', 'lifestyle'].includes(cat), trending: j === 2 || i % 7 === 0, exclusive: i === 11, sponsored: i === 29, opinion: cat === 'opinion' };
      const doc = {
        translations: { en: { title: en, slug, excerpt: exEn, content: contentEn, subtitle: '', reviewStatus: 'reviewed', metaDescription: exEn.slice(0, 155) }, hi: { title: hi, slug, excerpt: exHi, content: contentHi, subtitle: '', reviewStatus: 'reviewed', reviewedBy: admin._id, reviewedAt: new Date(), metaDescription: exHi.slice(0, 155) } },
        category: cats[cat]._id, author: authors[au]._id, coAuthors: cat === 'national' && j === 0 ? [authors['newsroom-desk']._id] : [], createdBy: admin._id, editor: admin._id, featuredImage: img._id,
        image: { caption: bi('Editorial photograph', 'संपादकीय फोटो'), credit: img.credit || 'Source credited in image metadata', alt: bi(en, hi), focal: { x: 50, y: 50 } },
        status: 'published', publishedAt: new Date(Date.now() - (1 + i * 4.3) * 36e5), tags, views: Math.round(2600 / (1 + i * 0.35)) + (i % 5) * 37, flags,
        seo: { focusKeyword: tags[0] }, readingTime: { en: readingTime(contentEn), hi: readingTime(contentHi) },
      };
      const ex = await Article.findOne({ 'translations.en.slug': slug });
      if (!ex) made.push(await Article.create(doc));
      else {
        const patch = { featuredImage: img._id, 'image.caption': doc.image.caption, 'image.credit': doc.image.credit, 'image.alt': doc.image.alt, ...(ex.flags && Object.values(ex.flags).some(Boolean) ? {} : { flags }) };
        // Refresh the stock seeded inline artwork only; leave manually edited article body untouched.
        for (const language of ['en', 'hi']) {
          const body = ex.translations?.[language]?.content || '';
          if (/Representative illustration|प्रतीकात्मक चित्र/.test(body)) {
            patch[`translations.${language}.content`] = body.replace(/(<figure>\s*<img\b[^>]*\bsrc=["'])[^"']+(["'][^>]*>)/i, `$1${img.secure_url}$2`).replace(/Representative illustration\. Image: Newsroom Studio/i, `Editorial photograph. Image: ${img.credit || 'Source credited in image metadata'}`).replace(/प्रतीकात्मक चित्र। छवि: न्यूज़रूम स्टूडियो/g, `संपादकीय फोटो। स्रोत: ${img.credit || 'चित्र मेटाडेटा में श्रेय'}`);
          }
        }
        await Article.updateOne({ _id: ex._id }, { $set: patch }); made.push(ex);
      }
    }
    if (!(await BreakingNews.countDocuments())) for (const [k, [en, hi, url]] of BREAKING.entries()) { const a = await Article.findOne({ 'translations.en.slug': url.split('/').pop() }); await BreakingNews.create({ text: bi(en, hi), article: a?._id, priority: BREAKING.length - k, active: true }); }
    if (!(await Comment.countDocuments())) for (const [k, [name, body]] of COMMENTS.entries()) await Comment.create({ article: made[k]._id, name, email: `${name.split(' ')[0].toLowerCase()}@example.com`, body, status: 'approved' });
    if (!(await Subscriber.countDocuments())) await Subscriber.insertMany(['reader1@example.com', 'reader2@example.com', 'reader3@example.com'].map((email, k) => ({ email, lang: k === 1 ? 'hi' : 'en' })));
    if (!(await Advertisement.countDocuments())) for (const [name, placement, file] of ADS) { const m = await media('ads', file, { alt: bi('Advertisement', 'विज्ञापन') }); await Advertisement.create({ name, placement, image: m._id, url: 'https://example.com/', altText: 'Advertisement', active: true }); }
  }
}
if (process.argv[1]?.endsWith('seed.js')) {
  await connectDB(env.mongoUri); const reset = process.argv.includes('--reset'); await seed({ reset });
  console.log(`Seed complete${reset ? ' (reset)' : ''}. Admin: ${env.seedEmail}`); await mongoose.disconnect();
}
