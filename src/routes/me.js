import { Router } from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import Course from '../models/Course.js';
import ExerciseWork from '../models/ExerciseWork.js';
import Payment from '../models/Payment.js';
import Progress from '../models/Progress.js';
import Quiz from '../models/Quiz.js';
import QuizAttempt from '../models/QuizAttempt.js';
import User from '../models/User.js';
import { requireAuth } from '../middleware/auth.js';
import { enrolledCourses } from '../services/enrollment.js';
import { asyncHandler, HttpError } from '../utils.js';

const router = Router();

// Matches the frontend's Records type: { enrolled: [slug], completed: [lessonId], payments: [...] }
router.get('/records', requireAuth, asyncHandler(async (req, res) => {
  const courses = await enrolledCourses(req.user.id);
  const [progress, payments, quizzes, passedIds, work] = await Promise.all([
    Progress.find({ user: req.user.id }),
    Payment.find({ user: req.user.id, status: { $in: ['success', 'failed'] } }).populate('course', 'slug').sort('-createdAt'),
    Quiz.find({ course: { $in: courses.map((c) => c._id) }, published: true }).select('course'),
    QuizAttempt.distinct('quiz', { user: req.user.id, passed: true }),
    ExerciseWork.find({ user: req.user.id }),
  ]);
  const slugOf = new Map(courses.map((c) => [c.id, c.slug]));
  const quizzesRequired = {};
  for (const q of quizzes) (quizzesRequired[slugOf.get(q.course.toString())] ??= []).push(q.id);
  const required = new Set(quizzes.map((q) => q.id));
  res.json({
    enrolled: courses.map((c) => c.slug),
    completed: progress.map((p) => p.lessonId),
    exercises: Object.fromEntries(work.map((w) => [w.lessonId, { checked: w.checked, submission: w.submission }])),
    quizzesRequired,                                   // { courseSlug: [quizId] } needed for the certificate
    quizzesPassed: passedIds.map(String).filter((id) => required.has(id)),
    payments: payments.filter((p) => p.course).map((p) => ({
      id: p.id, courseSlug: p.course.slug, amount: p.amount, date: p.createdAt, status: p.status, reference: p.reference,
    })),
  });
}));

// Where to send the money for a bank transfer, and whether the student has already told us they paid.
router.get('/payment-info', requireAuth, asyncHandler(async (req, res) => {
  const course = await Course.findOne({ type: 'main', published: true }).sort('createdAt');
  const { name, accountName, accountNumber, note } = config.bank;
  res.json({
    courseTitle: course?.title, amount: course?.price ?? 0,
    bank: accountNumber ? { bankName: name, accountName, accountNumber, note } : null,
    claimedAt: req.user.paymentClaim?.claimedAt ?? null,
  });
}));

// "I have paid": lets the admin know to check, with the reference or the name on the transfer.
router.post('/payment-claim', requireAuth, asyncHandler(async (req, res) => {
  const { note } = z.object({ note: z.string().trim().min(2, 'Add your payment reference or the name on the transfer.').max(300) }).parse(req.body);
  if (req.user.approvalStatus !== 'pending') throw new HttpError(400, 'Your account is not waiting for approval.');
  await User.updateOne({ _id: req.user._id }, { paymentClaim: { note, claimedAt: new Date() } });
  res.json({ ok: true });
}));

export default router;
