// Writes seed-assets/manifest.json (what images the generator must produce). Run: node src/scripts/manifest.js
import fs from 'fs';
import { CATEGORIES, AUTHORS, ARTICLES, ADS, slugOf } from './seedData.js';
const m = [
  ...ARTICLES.map((a) => ({ kind: 'articles', name: slugOf(a[2]), palette: a[0], w: 1280, h: 720 })),
  ...CATEGORIES.map(([s]) => ({ kind: 'categories', name: s, palette: s, w: 1280, h: 720 })),
  ...AUTHORS.map((a) => ({ kind: 'authors', name: a.slug, palette: 'opinion', w: 400, h: 400, initials: a.initials })),
  { kind: 'ads', name: 'ad-header', palette: 'technology', w: 970, h: 90, label: '970 × 90' }, { kind: 'ads', name: 'ad-billboard', palette: 'business', w: 970, h: 250, label: '970 × 250' },
  { kind: 'ads', name: 'ad-sidebar', palette: 'science', w: 300, h: 250, label: '300 × 250' }, { kind: 'ads', name: 'ad-article', palette: 'lifestyle', w: 728, h: 90, label: '728 × 90' },
];
fs.writeFileSync(new URL('../../seed-assets/manifest.json', import.meta.url), JSON.stringify(m, null, 1));
console.log('manifest entries:', m.length);
