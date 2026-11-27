// Usage: set ADMIN_EMAIL, ADMIN_NAME and ADMIN_PASSWORD in .env, then run `npm run create-admin`.
// Running it again resets that account's password to the current ADMIN_PASSWORD.
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { config } from './config.js';
import User from './models/User.js';

const password = process.env.ADMIN_PASSWORD;
if (!config.adminEmail) throw new Error('Set ADMIN_EMAIL in .env first.');
if (!password || password.length < 10) throw new Error('Set ADMIN_PASSWORD (at least 10 characters) in .env first.');

await mongoose.connect(config.mongoUri);
const hash = await bcrypt.hash(password, 12);
await User.updateOne(
  { email: config.adminEmail },
  { $set: { role: 'admin', password: hash, emailVerified: true, passwordChangedAt: new Date() }, $setOnInsert: { name: process.env.ADMIN_NAME || 'Admin', email: config.adminEmail } },
  { upsert: true },
);
console.log(`Admin account ready: ${config.adminEmail}`);
await mongoose.disconnect();
