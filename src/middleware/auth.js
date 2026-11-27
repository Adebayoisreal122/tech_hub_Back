import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import User from '../models/User.js';
import { asyncHandler, HttpError } from '../utils.js';

async function userFromRequest(req) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return null;
  try {
    const payload = jwt.verify(token, config.jwtSecret);
    const user = await User.findById(payload.sub); // role is read from the database on every request
    // A password reset signs out every session that started before it.
    if (user?.passwordChangedAt && payload.iat < Math.floor(user.passwordChangedAt.getTime() / 1000)) return null;
    return user;
  } catch {
    return null;
  }
}

export const requireAuth = asyncHandler(async (req, res, next) => {
  const user = await userFromRequest(req);
  if (!user) throw new HttpError(401, 'Please log in to continue.');
  req.user = user;
  next();
});

export const optionalAuth = asyncHandler(async (req, res, next) => {
  req.user = await userFromRequest(req);
  next();
});

export const requireAdmin = (req, res, next) =>
  req.user?.role === 'admin' ? next() : next(new HttpError(403, 'Admin access only.'));
