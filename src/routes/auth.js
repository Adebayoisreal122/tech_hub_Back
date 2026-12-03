import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { config } from '../config.js';
import User from '../models/User.js';
import Token from '../models/Token.js';
import { requireAuth } from '../middleware/auth.js';
import { sendPasswordResetEmail, sendVerificationEmail } from '../services/email.js';
import { consumeToken, issueToken, recentlyIssued } from '../services/tokens.js';
import { asyncHandler, HttpError } from '../utils.js';

const router = Router();
const MINUTE = 60 * 1000;
const email = z.string().trim().toLowerCase().email('Enter a valid email address.');
const password = z.string().min(6, 'Password must be at least 6 characters.').max(100);

const registerSchema = z.object({ name: z.string().trim().min(2, 'Enter your full name.').max(80), email, password });
const loginSchema = z.object({ email, password: z.string().min(1, 'Enter your password.') });

const signToken = (user) => jwt.sign({ sub: user.id, role: user.role }, config.jwtSecret, { expiresIn: config.jwtExpiresIn });

// Tighter limit for endpoints that send email (each instance keeps its own counter per IP).
const emailLimiter = () => rateLimit({ windowMs: 15 * MINUTE, limit: 5, standardHeaders: true, legacyHeaders: false, message: { message: 'Too many requests. Try again in a few minutes.' } });

async function sendVerification(user) {
  const token = await issueToken(user.id, 'verify', 24 * 60 * MINUTE);
  await sendVerificationEmail(user, token);
}

router.post('/register', asyncHandler(async (req, res) => {
  const data = registerSchema.parse(req.body);
  // The admin email is reserved: the admin account is created with `npm run create-admin`,
  // so nobody can claim it by registering first.
  if (data.email === config.adminEmail || (await User.exists({ email: data.email }))) {
    throw new HttpError(409, 'An account with this email already exists.');
  }
  const user = await User.create({
    name: data.name, email: data.email, password: await bcrypt.hash(data.password, 12),
    approvalStatus: config.requireApproval ? 'pending' : 'approved', // pending students wait for the admin to confirm their payment
  });
  if (config.requireEmailVerification) {
    // Sent in the background; the student can request another link from the portal if this one fails.
    sendVerification(user).catch((err) => console.error('Verification email failed:', err.message));
  }
  res.status(201).json({ token: signToken(user), user: user.toPublic() });
}));

router.post('/login', asyncHandler(async (req, res) => {
  const data = loginSchema.parse(req.body);
  const user = await User.findOne({ email: data.email }).select('+password');
  const ok = user && (await bcrypt.compare(data.password, user.password));
  if (!ok) throw new HttpError(401, 'Invalid email or password.');
  res.json({ token: signToken(user), user: user.toPublic() });
}));

router.get('/me', requireAuth, (req, res) => res.json(req.user.toPublic()));

// --- Email verification ---------------------------------------------------------------

// Called by the /verify-email page (POST, so link scanners that only fetch URLs cannot use up the token).
router.post('/verify-email', asyncHandler(async (req, res) => {
  const { token } = z.object({ token: z.string({ required_error: 'This confirmation link is invalid.' }).min(1, 'This confirmation link is invalid.') }).parse(req.body);
  const record = await consumeToken(token, 'verify');
  if (!record) throw new HttpError(400, 'This confirmation link is invalid or has expired. Request a new one from your portal.');
  await User.updateOne({ _id: record.user }, { emailVerified: true });
  res.json({ message: 'Email confirmed.' });
}));

router.post('/resend-verification', emailLimiter(), requireAuth, asyncHandler(async (req, res) => {
  if (!config.requireEmailVerification || req.user.emailVerified) return res.json({ message: 'Your email does not need to be confirmed.' });
  if (await recentlyIssued(req.user.id, 'verify', MINUTE)) {
    throw new HttpError(429, 'A link was just sent. Please wait a minute before asking for another.');
  }
  try {
    await sendVerification(req.user);
  } catch (err) {
    console.error('Verification email failed:', err.message);
    throw new HttpError(502, 'We could not send the email. Please try again shortly.');
  }
  res.json({ message: 'Confirmation email sent.' });
}));

// --- Password reset -------------------------------------------------------------------

// Always answers the same way, so it cannot be used to find out which emails have accounts.
router.post('/forgot-password', emailLimiter(), asyncHandler(async (req, res) => {
  const data = z.object({ email }).parse(req.body);
  const user = await User.findOne({ email: data.email });
  if (user && !(await recentlyIssued(user.id, 'reset', MINUTE))) {
    issueToken(user.id, 'reset', 60 * MINUTE)
      .then((token) => sendPasswordResetEmail(user, token))
      .catch((err) => console.error('Password reset email failed:', err.message));
  }
  res.json({ message: 'If an account exists for that email, a reset link is on its way.' });
}));

router.post('/reset-password', asyncHandler(async (req, res) => {
  const data = z.object({ token: z.string({ required_error: 'This reset link is invalid.' }).min(1, 'This reset link is invalid.'), password }).parse(req.body);
  const record = await consumeToken(data.token, 'reset');
  if (!record) throw new HttpError(400, 'This reset link is invalid or has expired. Request a new one.');

  await User.updateOne({ _id: record.user }, {
    password: await bcrypt.hash(data.password, 12),
    passwordChangedAt: new Date(), // signs out existing sessions
    emailVerified: true,           // they just proved they control this inbox
  });
  await Token.deleteMany({ user: record.user }); // clear any other pending links
  res.json({ message: 'Password updated. You can now log in.' });
}));

export default router;
