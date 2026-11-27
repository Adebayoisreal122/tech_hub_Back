import cors from 'cors';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import morgan from 'morgan';
import { config } from './config.js';
import { errorHandler, notFound } from './middleware/error.js';
import adminRoutes from './routes/admin.js';
import authRoutes from './routes/auth.js';
import courseRoutes from './routes/courses.js';
import meRoutes from './routes/me.js';
import paymentRoutes, { paystackWebhook } from './routes/payments.js';
import progressRoutes from './routes/progress.js';

const app = express();
app.set('trust proxy', 1); // correct client IPs behind Render, Railway, Nginx, etc.
app.use(helmet());
app.use(cors({ origin: config.frontendUrl }));
if (!config.isProd) app.use(morgan('dev'));

// The webhook needs the raw body to verify Paystack's signature, so it is mounted before express.json().
app.post('/api/payments/webhook', express.raw({ type: '*/*', limit: '100kb' }), paystackWebhook);

app.use(express.json({ limit: '100kb' }));
app.get('/api/health', (req, res) => res.json({ ok: true }));

app.use('/api/auth', rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false, message: { message: 'Too many attempts. Try again in a few minutes.' } }), authRoutes);
app.use('/api/courses', courseRoutes);
app.use('/api/me', meRoutes);
app.use('/api/progress', progressRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/admin', adminRoutes);

app.use(notFound);
app.use(errorHandler);

export default app;
