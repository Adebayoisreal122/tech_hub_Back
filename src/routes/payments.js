import crypto from 'crypto';
import { Router } from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import Enrollment from '../models/Enrollment.js';
import Payment from '../models/Payment.js';
import { requireAuth } from '../middleware/auth.js';
import { priceWithCoupon } from '../services/coupons.js';
import { fulfillPayment, paymentMatches } from '../services/enrollment.js';
import { findCourse } from '../services/courseView.js';
import { initializeTransaction, isValidSignature, verifyTransaction } from '../services/paystack.js';
import { asyncHandler, HttpError } from '../utils.js';

const router = Router();

// POST /payments/initialize  { courseId, couponCode? } -> { authorization_url, reference }
router.post('/initialize', requireAuth, asyncHandler(async (req, res) => {
  if (config.requireEmailVerification && !req.user.emailVerified) throw new HttpError(403, 'Please confirm your email address before enrolling.');
  if (req.user.approvalStatus === 'rejected') throw new HttpError(403, 'Your account was declined. Please contact us.');
  const { courseId, couponCode } = z.object({ courseId: z.string().min(1, 'courseId is required.'), couponCode: z.string().optional() }).parse(req.body);
  const course = await findCourse(courseId);
  if (!course || !course.published) throw new HttpError(404, 'Course not found.');
  if (course.type !== 'main' || course.price <= 0) throw new HttpError(400, 'Bonus courses are included free with the main course.');
  if (await Enrollment.exists({ user: req.user.id, course: course.id })) throw new HttpError(409, 'You are already enrolled in this course.');

  const pricing = await priceWithCoupon(course, couponCode, req.user.id);
  const reference = `ITH-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  const payment = await Payment.create({
    user: req.user.id, course: course.id, reference,
    amount: pricing.amount, originalAmount: pricing.originalAmount, discount: pricing.discount, coupon: pricing.code,
  });

  // A 100% coupon: nothing to pay, so enrol straight away and send the student through the normal confirmation page.
  if (pricing.amount <= 0) {
    await fulfillPayment(payment, { channel: 'coupon' });
    return res.json({ authorization_url: `${config.frontendUrl}/payment/verify?reference=${reference}`, reference });
  }

  try {
    const data = await initializeTransaction({
      email: req.user.email,
      amount: Math.round(pricing.amount * 100), // kobo
      currency: 'NGN',
      reference,
      callback_url: `${config.frontendUrl}/payment/verify`,
      metadata: { userId: req.user.id, courseId: course.id, courseTitle: course.title, coupon: pricing.code },
    });
    res.json({ authorization_url: data.authorization_url, reference });
  } catch (err) {
    await Payment.updateOne({ _id: payment._id }, { status: 'failed' });
    throw err;
  }
}));

// GET /payments/verify/:reference  (called by the /payment/verify page after Paystack redirects back)
router.get('/verify/:reference', requireAuth, asyncHandler(async (req, res) => {
  const payment = await Payment.findOne({ reference: req.params.reference });
  if (!payment || (payment.user.toString() !== req.user.id && req.user.role !== 'admin')) throw new HttpError(404, 'Payment not found.');
  if (payment.status === 'success') return res.json({ status: 'success', reference: payment.reference });

  const data = await verifyTransaction(payment.reference);
  if (data.status === 'success') {
    if (!paymentMatches(payment, data)) throw new HttpError(400, 'Payment amount does not match the course price.');
    await fulfillPayment(payment, data);
    return res.json({ status: 'success', reference: payment.reference });
  }
  if (['failed', 'reversed'].includes(data.status)) await Payment.updateOne({ _id: payment._id, status: 'pending' }, { status: 'failed' });
  throw new HttpError(402, 'Payment has not been completed.');
}));

// POST /payments/webhook  (mounted in app.js with a raw body parser so the signature can be checked)
export const paystackWebhook = asyncHandler(async (req, res) => {
  if (!isValidSignature(req.body, req.headers['x-paystack-signature'])) return res.sendStatus(401);

  const event = JSON.parse(req.body.toString('utf8'));
  if (event.event === 'charge.success') {
    const data = event.data;
    const payment = await Payment.findOne({ reference: data.reference });
    if (payment && paymentMatches(payment, data)) await fulfillPayment(payment, data);
    else console.warn(`Webhook ignored for reference ${data.reference}: unknown reference or amount mismatch`);
  }
  res.sendStatus(200); // always acknowledge valid events so Paystack stops retrying
});

export default router;
