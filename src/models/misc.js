import mongoose from 'mongoose';
const { Schema } = mongoose; const ref = (m) => ({ type: Schema.Types.ObjectId, ref: m });
const bi = (d = '') => ({ en: { type: String, default: d }, hi: { type: String, default: d } });
export const Role = mongoose.model('Role', new Schema({ name: { type: String, unique: true, required: true }, label: String, permissions: [String], system: { type: Boolean, default: false } }, { timestamps: true }));
export const Setting = mongoose.model('Setting', new Schema({ key: { type: String, unique: true, required: true }, value: Schema.Types.Mixed }, { timestamps: true }));
export const Page = mongoose.model('Page', new Schema({
  slug: { type: String, unique: true, required: true }, title: bi(), content: bi(),
  seo: { en: { title: String, description: String, canonical: String, noindex: Boolean }, hi: { title: String, description: String, canonical: String, noindex: Boolean } },
  status: { type: String, enum: ['draft', 'published'], default: 'published' },
}, { timestamps: true }));
export const Menu = mongoose.model('Menu', new Schema({
  key: { type: String, unique: true, required: true },
  items: [{ label: bi(), url: String, newTab: Boolean, children: [{ label: bi(), url: String, newTab: Boolean }] }],
}, { timestamps: true }));
export const BreakingNews = mongoose.model('BreakingNews', new Schema({
  text: bi(), url: String, article: ref('Article'), active: { type: Boolean, default: true }, expiresAt: Date, priority: { type: Number, default: 0 },
}, { timestamps: true }));
export const Comment = mongoose.model('Comment', new Schema({
  article: { ...ref('Article'), index: true }, name: { type: String, required: true, maxlength: 80 }, email: { type: String, required: true },
  body: { type: String, required: true, maxlength: 2000 }, status: { type: String, enum: ['pending', 'approved', 'spam', 'rejected'], default: 'pending', index: true },
}, { timestamps: true }));
export const Advertisement = mongoose.model('Advertisement', new Schema({
  name: { type: String, required: true }, placement: { type: String, enum: ['header', 'sidebar', 'inline', 'footer', 'homepage-mid', 'article-top', 'article-bottom'], index: true },
  image: ref('Media'), url: String, altText: String, html: String, active: { type: Boolean, default: true },
  startsAt: Date, endsAt: Date, impressions: { type: Number, default: 0 }, clicks: { type: Number, default: 0 },
}, { timestamps: true }));
export const Subscriber = mongoose.model('Subscriber', new Schema({
  email: { type: String, required: true, unique: true, lowercase: true }, lang: { type: String, default: 'en' }, status: { type: String, enum: ['active', 'unsubscribed'], default: 'active' },
}, { timestamps: true }));
export const Newsletter = mongoose.model('Newsletter', new Schema({
  subject: bi(), body: bi(), status: { type: String, enum: ['draft', 'sent'], default: 'draft' }, sentAt: Date, recipients: Number, createdBy: ref('User'),
}, { timestamps: true }));
export const ActivityLog = mongoose.model('ActivityLog', new Schema({
  user: ref('User'), action: { type: String, index: true }, entity: String, entityId: String, meta: Schema.Types.Mixed, ip: String,
}, { timestamps: { createdAt: true, updatedAt: false } }));
export const DailyView = mongoose.model('DailyView', new Schema({
  date: { type: String, index: true }, article: ref('Article'), category: ref('Category'), count: { type: Number, default: 0 },
}).index({ date: 1, article: 1 }, { unique: true }));
