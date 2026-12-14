import { v2 as cloudinary } from 'cloudinary';
import { env } from './env.js';
const c = env.cloudinary;
export const cloudinaryReady = !!(c.cloud_name && c.api_key && c.api_secret);
if (cloudinaryReady) cloudinary.config({ ...c, secure: true });

export function uploadBuffer(buffer, { folder = 'newsroom', resource_type = 'auto' } = {}) {
  if (!cloudinaryReady) throw Object.assign(new Error('Cloudinary is not configured'), { status: 503 });
  return new Promise((resolve, reject) => {
    cloudinary.uploader
      .upload_stream({ folder, resource_type, use_filename: false, unique_filename: true }, (e, r) => (e ? reject(e) : resolve(r)))
      .end(buffer);
  });
}
export async function destroyAsset(public_id, resource_type = 'image') {
  if (!cloudinaryReady || !public_id) return { skipped: true };
  return cloudinary.uploader.destroy(public_id, { resource_type, invalidate: true });
}
// Optimized delivery URL: auto format, auto quality, responsive width
export function deliveryUrl(public_id, resource_type, { w, h, crop = 'fill', gravity = 'auto' } = {}) {
  if (!cloudinaryReady || !public_id) return null;
  if (resource_type === 'video') return cloudinary.url(public_id, { resource_type, secure: true, fetch_format: 'auto', quality: 'auto' });
  const t = { secure: true, resource_type, fetch_format: 'auto', quality: 'auto' };
  if (w) Object.assign(t, { width: w, crop: h ? crop : 'limit', ...(h ? { height: h, gravity } : {}) });
  return cloudinary.url(public_id, t);
}
