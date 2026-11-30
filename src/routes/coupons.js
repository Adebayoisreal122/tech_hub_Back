import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { findCourse } from '../services/courseView.js';
import { priceWithCoupon } from '../services/coupons.js';
import { asyncHandler, HttpError } from '../utils.js';

const router = Router();

// POST /coupons/validate { code, courseId } -> the discounted price, shown before the student pays
router.post('/validate', requireAuth, asyncHandler(async (req, res) => {
  const { code, courseId } = z.object({ code: z.string().trim().min(1, 'Enter a coupon code.'), courseId: z.string().min(1) }).parse(req.body);
  const course = await findCourse(courseId);
  if (!course || course.type !== 'main') throw new HttpError(404, 'Course not found.');
  const { code: applied, originalAmount, discount, amount } = await priceWithCoupon(course, code, req.user.id);
  res.json({ code: applied, originalAmount, discount, amount });
}));

export default router;
