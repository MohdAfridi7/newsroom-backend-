import mongoose from 'mongoose';
const { Schema } = mongoose; const ref = (m) => ({ type: Schema.Types.ObjectId, ref: m });
const bi = (d = '') => ({ en: { type: String, default: d }, hi: { type: String, default: d } });
const seoLang = { title: String, description: String, canonical: String, ogImage: ref('Media'), noindex: Boolean, nofollow: Boolean };
export const Category = mongoose.model('Category', new Schema({
  slug: { type: String, required: true, unique: true },
  name: bi(), description: bi(), image: ref('Media'), parent: ref('Category'),
  order: { type: Number, default: 0 }, showOnHome: { type: Boolean, default: true }, active: { type: Boolean, default: true },
  seo: { en: seoLang, hi: seoLang },
}, { timestamps: true }));
export const Author = mongoose.model('Author', new Schema({
  slug: { type: String, required: true, unique: true },
  name: bi(), bio: bi(), designation: bi(), photo: ref('Media'), user: ref('User'),
  email: String, social: { twitter: String, facebook: String, linkedin: String, instagram: String, website: String },
  active: { type: Boolean, default: true },
  seo: { en: seoLang, hi: seoLang },
}, { timestamps: true }));
