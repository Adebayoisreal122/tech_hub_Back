import crypto from 'crypto';
import Token from '../models/Token.js';

const hash = (raw) => crypto.createHash('sha256').update(raw).digest('hex');

/** Creates a new token (replacing any older one of the same type) and returns the raw value for the email link. */
export async function issueToken(userId, type, ttlMs) {
  const raw = crypto.randomBytes(32).toString('hex');
  await Token.deleteMany({ user: userId, type });
  await Token.create({ user: userId, type, tokenHash: hash(raw), expiresAt: new Date(Date.now() + ttlMs) });
  return raw;
}

/** Finds and deletes in one step, so a link can only be used once even if clicked twice at the same time. */
export const consumeToken = (raw, type) =>
  Token.findOneAndDelete({ tokenHash: hash(raw), type, expiresAt: { $gt: new Date() } });

export const recentlyIssued = (userId, type, withinMs) =>
  Token.exists({ user: userId, type, createdAt: { $gt: new Date(Date.now() - withinMs) } });
