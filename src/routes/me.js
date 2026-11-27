import { Router } from 'express';
import Payment from '../models/Payment.js';
import Progress from '../models/Progress.js';
import { requireAuth } from '../middleware/auth.js';
import { enrolledCourses } from '../services/enrollment.js';
import { asyncHandler } from '../utils.js';

const router = Router();

// Matches the frontend's Records type: { enrolled: [slug], completed: [lessonId], payments: [...] }
router.get('/records', requireAuth, asyncHandler(async (req, res) => {
  const [courses, progress, payments] = await Promise.all([
    enrolledCourses(req.user.id),
    Progress.find({ user: req.user.id }),
    Payment.find({ user: req.user.id, status: { $in: ['success', 'failed'] } }).populate('course', 'slug').sort('-createdAt'),
  ]);
  res.json({
    enrolled: courses.map((c) => c.slug),
    completed: progress.map((p) => p.lessonId),
    payments: payments.filter((p) => p.course).map((p) => ({
      id: p.id, courseSlug: p.course.slug, amount: p.amount, date: p.createdAt, status: p.status, reference: p.reference,
    })),
  });
}));

export default router;
