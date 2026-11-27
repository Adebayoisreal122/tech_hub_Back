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
  adminEmail: (process.env.ADMIN_EMAIL || '').trim().toLowerCase(),
};

if (config.isProd && !config.smtp.host) throw new Error('Set SMTP_HOST (and SMTP_USER, SMTP_PASS, EMAIL_FROM) so verification and reset emails can be sent.');
