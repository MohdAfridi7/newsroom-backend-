import 'dotenv/config';
const need = ['MONGODB_URI', 'JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET'];
export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: +(process.env.PORT || 5000),
  mongoUri: process.env.MONGODB_URI,
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  apiPublicUrl: (process.env.API_PUBLIC_URL || `http://localhost:${process.env.PORT || 5000}`).replace(/\/$/, ''),
  siteUrl: (process.env.SITE_URL || (process.env.CLIENT_URL || 'http://localhost:5173').split(',')[0].trim()).replace(/\/$/, ''),
  accessSecret: process.env.JWT_ACCESS_SECRET,
  refreshSecret: process.env.JWT_REFRESH_SECRET,
  accessTtl: process.env.ACCESS_TOKEN_TTL || '15m',
  refreshDays: +(process.env.REFRESH_TOKEN_DAYS || 7),
  cloudinary: {
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
  },
  seedEmail: process.env.SEED_ADMIN_EMAIL || 'admin@newsroom.local',
  seedPassword: process.env.SEED_ADMIN_PASSWORD || 'Admin@12345',
};
export function assertEnv() {
  const miss = need.filter((k) => !process.env[k]);
  if (miss.length) throw new Error('Missing env: ' + miss.join(', '));
  if (env.nodeEnv === 'production') {
    for (const key of ['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET']) {
      const value = process.env[key] || '';
      if (value.length < 32 || /change_me|change-this|replace-me/i.test(value)) {
        throw new Error(`${key} must be a unique secret of at least 32 characters in production.`);
      }
    }
    if (!process.env.SEED_ADMIN_PASSWORD || env.seedPassword === 'Admin@12345' || env.seedPassword.length < 12) {
      throw new Error('Set a unique SEED_ADMIN_PASSWORD of at least 12 characters before starting production.');
    }
    if (!process.env.API_PUBLIC_URL) throw new Error('Set API_PUBLIC_URL to the public HTTPS URL of the backend.');
    for (const [key, value] of [['CLIENT_URL', env.clientUrl], ['SITE_URL', env.siteUrl], ['API_PUBLIC_URL', env.apiPublicUrl]]) {
      try { const u = new URL(value.split(',')[0].trim()); if (u.protocol !== 'https:') throw new Error(); }
      catch { throw new Error(`${key} must contain a valid HTTPS URL.`); }
    }
  }
}
