import Article from '../models/Article.js';
import { BreakingNews } from '../models/misc.js';
// Publishes scheduled articles whose time has come; expires breaking news.
export async function runScheduler() {
  const now = new Date();
  const due = await Article.find({ status: 'scheduled', publishAt: { $lte: now } });
  for (const a of due) { a.status = 'published'; a.publishedAt = a.publishAt; a.publishAt = undefined; await a.save(); }
  await BreakingNews.updateMany({ active: true, expiresAt: { $lte: now } }, { active: false });
  return due.length;
}
export const startScheduler = () => setInterval(() => runScheduler().catch((e) => console.error('scheduler', e.message)), 60_000);
