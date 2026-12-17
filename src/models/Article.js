import mongoose from 'mongoose';
const { Schema } = mongoose; const ref = (m, x = {}) => ({ type: Schema.Types.ObjectId, ref: m, ...x });
const tr = new Schema({
  title: { type: String, default: '', trim: true }, subtitle: { type: String, default: '' }, excerpt: { type: String, default: '' },
  content: { type: String, default: '' }, slug: { type: String, default: '', index: true },
  seoTitle: String, metaDescription: String, canonicalUrl: String, ogTitle: String, ogDescription: String,
  // translation workflow: only 'reviewed' Hindi is public
  reviewStatus: { type: String, enum: ['missing', 'draft', 'pending', 'reviewed'], default: 'missing' },
  translatedBy: ref('User'), reviewedBy: ref('User'), reviewedAt: Date,
}, { _id: false });
const s = new Schema({
  translations: { en: { type: tr, default: () => ({}) }, hi: { type: tr, default: () => ({}) } },
  category: ref('Category', { index: true }), categories: [ref('Category')], tags: [{ type: String, trim: true }],
  author: ref('Author', { index: true }), coAuthors: [ref('Author')], editor: ref('User'), createdBy: ref('User', { index: true }),
  featuredImage: ref('Media'),
  image: { caption: { en: String, hi: String }, credit: String, alt: { en: String, hi: String }, focal: { x: { type: Number, default: 50 }, y: { type: Number, default: 50 } } },
  flags: { breaking: Boolean, featured: Boolean, editorsPick: Boolean, trending: Boolean, exclusive: Boolean, sponsored: Boolean, opinion: Boolean },
  seo: { focusKeyword: String, ogImage: ref('Media'), noindex: { type: Boolean, default: false }, nofollow: { type: Boolean, default: false } },
  status: { type: String, enum: ['draft', 'pending_review', 'approved', 'scheduled', 'published', 'unpublished', 'archived'], default: 'draft', index: true },
  publishAt: Date, publishedAt: Date,
  views: { type: Number, default: 0, index: true },
  readingTime: { en: Number, hi: Number },
  reviewNotes: String,
}, { timestamps: true });
s.index({ 'translations.en.title': 'text', 'translations.en.excerpt': 'text', 'translations.en.content': 'text', 'translations.hi.title': 'text', 'translations.hi.excerpt': 'text', 'translations.hi.content': 'text', tags: 'text' }, { default_language: 'none', name: 'article_text' });
s.index({ status: 1, publishedAt: -1 });
s.index({ status: 1, category: 1, publishedAt: -1 });
s.index({ status: 1, author: 1, publishedAt: -1 });
s.index({ status: 1, categories: 1, publishedAt: -1 });
s.index({ status: 1, views: -1, publishedAt: -1 });
export default mongoose.model('Article', s);
