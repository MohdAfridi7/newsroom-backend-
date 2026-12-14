import mongoose from 'mongoose';
import { deliveryUrl } from '../config/cloudinary.js';
const s = new mongoose.Schema({
  public_id: { type: String, required: true, unique: true },
  external: { type: Boolean, default: false }, // true = demo/seed asset served by this API (not Cloudinary)
  secure_url: { type: String, required: true },
  resource_type: { type: String, enum: ['image', 'video', 'raw'], default: 'image', index: true },
  format: String, width: Number, height: Number, bytes: Number, folder: String,
  originalName: String,
  usage: { type: String, enum: ['featured', 'inline', 'author', 'category', 'logo', 'advertisement', 'general'], default: 'general', index: true },
  alt: { en: { type: String, default: '' }, hi: { type: String, default: '' } },
  caption: { en: { type: String, default: '' }, hi: { type: String, default: '' } },
  credit: { type: String, default: '' },
  focal: { x: { type: Number, default: 50 }, y: { type: Number, default: 50 } },
  uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });
s.index({ originalName: 'text', credit: 'text', 'alt.en': 'text' });
s.set('toJSON', {
  transform: (_, r) => {
    const v = (w, h) => (r.external ? r.secure_url : deliveryUrl(r.public_id, r.resource_type, { w, h }) || r.secure_url);
    r.urls = { original: r.secure_url, thumb: v(320, 200), sm: v(480), md: v(800), lg: v(1280), xl: v(1920) };
    delete r.__v; return r;
  },
});
export default mongoose.model('Media', s);
