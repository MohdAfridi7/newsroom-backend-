import { Router } from 'express';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { z } from 'zod';
import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';
import User from '../models/User.js';
import { validate } from '../middleware/misc.js';
import { requireAuth, logActivity } from '../middleware/auth.js';
import { asyncHandler, HttpError } from '../utils/helpers.js';

const r = Router();
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false, skip: () => env.nodeEnv === 'test' });
const refreshLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false, skip: () => env.nodeEnv === 'test' });
const trustedOrigins = new Set(env.clientUrl.split(',').map((value) => {
  try { return new URL(value.trim()).origin; } catch { return value.trim().replace(/\/$/, ''); }
}).filter(Boolean));
function requireTrustedOrigin(req, _res, next) {
  const origin = req.get('origin');
  const fetchSite = req.get('sec-fetch-site');
  if ((origin && !trustedOrigins.has(origin)) || fetchSite === 'cross-site') return next(new HttpError(403, 'Untrusted request origin'));
  next();
}
const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');
const access = (u) => jwt.sign({ sub: String(u._id), role: u.role }, env.accessSecret, { expiresIn: env.accessTtl });
const cookieOpts = { httpOnly: true, sameSite: env.nodeEnv === 'production' ? 'none' : 'lax', secure: env.nodeEnv === 'production', path: '/api/auth', maxAge: env.refreshDays * 864e5 };
async function issue(res, user) {
  const refresh = jwt.sign({ sub: String(user._id), jti: crypto.randomUUID() }, env.refreshSecret, { expiresIn: `${env.refreshDays}d` });
  const u = await User.findById(user._id).select('+refreshTokens');
  u.refreshTokens = [...u.refreshTokens.filter((t) => t.expires > new Date()).slice(-4), { hash: sha(refresh), expires: new Date(Date.now() + env.refreshDays * 864e5) }];
  await u.save();
  res.cookie('refreshToken', refresh, cookieOpts);
  return access(user);
}
r.post('/login', limiter, validate(z.object({ email: z.string().email(), password: z.string().min(1) })), asyncHandler(async (req, res) => {
  const user = await User.findOne({ email: req.body.email.toLowerCase() }).select('+password');
  if (!user || !user.active || !(await user.compare(req.body.password))) throw new HttpError(401, 'Invalid email or password');
  user.lastLogin = new Date(); await user.save();
  const token = await issue(res, user);
  req.user = user; logActivity(req, 'login', 'User', user._id);
  res.json({ success: true, accessToken: token, user });
}));
r.post('/refresh', refreshLimiter, requireTrustedOrigin, asyncHandler(async (req, res) => {
  const t = req.cookies?.refreshToken; if (!t) throw new HttpError(401, 'No refresh token');
  let p; try { p = jwt.verify(t, env.refreshSecret); } catch { throw new HttpError(401, 'Invalid refresh token'); }
  const user = await User.findById(p.sub).select('+refreshTokens');
  if (!user || !user.active) throw new HttpError(401, 'Account not available');
  const h = sha(t);
  if (!user.refreshTokens.some((x) => x.hash === h)) { user.refreshTokens = []; await user.save(); throw new HttpError(401, 'Refresh token reuse detected'); }
  user.refreshTokens = user.refreshTokens.filter((x) => x.hash !== h); await user.save(); // rotation
  res.json({ success: true, accessToken: await issue(res, user), user });
}));
r.post('/logout', refreshLimiter, requireTrustedOrigin, asyncHandler(async (req, res) => {
  const t = req.cookies?.refreshToken;
  if (t) { try { const p = jwt.verify(t, env.refreshSecret); await User.updateOne({ _id: p.sub }, { $pull: { refreshTokens: { hash: sha(t) } } }); } catch { /* ignore */ } }
  res.clearCookie('refreshToken', { ...cookieOpts, maxAge: undefined }); res.json({ success: true });
}));
r.get('/me', requireAuth, (req, res) => res.json({ success: true, user: req.user, permissions: req.perms }));
r.put('/password', requireAuth, validate(z.object({ current: z.string(), next: z.string().min(8) })), asyncHandler(async (req, res) => {
  const u = await User.findById(req.user._id).select('+password');
  if (!(await u.compare(req.body.current))) throw new HttpError(400, 'Current password is incorrect');
  u.password = req.body.next; u.refreshTokens = []; await u.save(); res.clearCookie('refreshToken', { ...cookieOpts, maxAge: undefined }); res.json({ success: true });
}));
export default r;
