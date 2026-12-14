import { env, assertEnv } from './config/env.js';
import { connectDB } from './config/db.js';
import { createApp } from './app.js';
import { startScheduler } from './utils/scheduler.js';
import { cloudinaryReady } from './config/cloudinary.js';
assertEnv();
await connectDB(env.mongoUri);
createApp().listen(env.port, () => {
  console.log(`API on :${env.port} | Cloudinary: ${cloudinaryReady ? 'ready' : 'NOT configured (uploads disabled)'}`);
  startScheduler();
});
