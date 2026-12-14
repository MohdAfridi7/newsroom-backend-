import 'dotenv/config';
const need = ['MONGODB_URI', 'JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET'];
export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: +(process.env.PORT || 5000),
  mongoUri: process.env.MONGODB_URI,
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  apiPublicUrl: (process.env.API_PUBLIC_URL || `http://localhost:${process.env.PORT || 5000}`).replace(/\/$/, ''),
  siteUrl: (process.env.SITE_URL || process.env.CLIENT_URL || 'http://localhost:5173').replace(/\/$/, ''),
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
}
