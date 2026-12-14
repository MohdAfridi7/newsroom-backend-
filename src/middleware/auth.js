import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import User from '../models/User.js';
import { Role, ActivityLog } from '../models/misc.js';
import { DEFAULT_ROLES } from '../config/permissions.js';
import { asyncHandler, HttpError } from '../utils/helpers.js';

const permCache = new Map();
export const clearPermCache = () => permCache.clear();
async function permsFor(role) {
  if (permCache.has(role)) return permCache.get(role);
  const doc = await Role.findOne({ name: role }).lean();
  const p = doc ? doc.permissions : DEFAULT_ROLES[role] || [];
  permCache.set(role, p); return p;
}
export const requireAuth = asyncHandler(async (req, _res, next) => {
  const h = req.headers.authorization || '';
  if (!h.startsWith('Bearer ')) throw new HttpError(401, 'Authentication required');
  let payload;
  try { payload = jwt.verify(h.slice(7), env.accessSecret); } catch { throw new HttpError(401, 'Invalid or expired token'); }
  const user = await User.findById(payload.sub);
  if (!user || !user.active) throw new HttpError(401, 'Account disabled or not found');
  req.user = user; req.perms = await permsFor(user.role);
  req.can = (p) => req.perms.includes('*') || req.perms.includes(p);
  next();
});
export const requirePerm = (...ps) => (req, _res, next) =>
  ps.some((p) => req.can(p)) ? next() : next(new HttpError(403, 'You do not have permission: ' + ps.join(' or ')));
export const logActivity = (req, action, entity, entityId, meta) =>
  ActivityLog.create({ user: req.user?._id, action, entity, entityId: String(entityId || ''), meta, ip: req.ip }).catch(() => {});
