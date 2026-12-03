import 'dotenv/config';

const required = (key) => {
  const value = process.env[key];
  if (!value) throw new Error(`Missing environment variable: ${key}`);
  return value;
};

export const config = {
  port: Number(process.env.PORT || 5000),
  isProd: process.env.NODE_ENV === 'production',
  mongoUri: required('MONGODB_URI'),
  jwtSecret: required('JWT_SECRET'),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  frontendUrl: (process.env.FRONTEND_URL || 'http://localhost:3000').replace(/\/$/, ''),
  paystackSecret: required('PAYSTACK_SECRET_KEY'),
  smtp: {
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT || 587),
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
  },
  emailFrom: process.env.EMAIL_FROM || 'Isrealight Tech Hub <no-reply@localhost>',
  // Email confirmation is off by default. Turn it on with REQUIRE_EMAIL_VERIFICATION=true (needs SMTP).
  requireEmailVerification: process.env.REQUIRE_EMAIL_VERIFICATION === 'true',
  // New students wait for admin approval (after the admin confirms their payment). Turn off with REQUIRE_APPROVAL=false.
  requireApproval: process.env.REQUIRE_APPROVAL !== 'false',
  bank: {
    name: process.env.BANK_NAME || '',
    accountName: process.env.BANK_ACCOUNT_NAME || '',
    accountNumber: process.env.BANK_ACCOUNT_NUMBER || '',
    note: process.env.PAYMENT_NOTE || '', // e.g. "Send your payment proof on WhatsApp: 080..."
  },
  adminEmail: (process.env.ADMIN_EMAIL || '').trim().toLowerCase(),
};

if (config.isProd && !config.smtp.host) {
  if (config.requireEmailVerification) throw new Error('REQUIRE_EMAIL_VERIFICATION is on, so set SMTP_HOST (and SMTP_USER, SMTP_PASS, EMAIL_FROM).');
  console.warn('SMTP_HOST is not set: password reset emails will not be sent.');
}
