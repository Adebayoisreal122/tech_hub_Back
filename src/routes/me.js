import { Router } from 'express';
import Payment from '../models/Payment.js';
import Progress from '../models/Progress.js';
import Quiz from '../models/Quiz.js';
import QuizAttempt from '../models/QuizAttempt.js';
import { requireAuth } from '../middleware/auth.js';
import { enrolledCourses } from '../services/enrollment.js';
import { asyncHandler } from '../utils.js';

const router = Router();

// Matches the frontend's Records type: { enrolled: [slug], completed: [lessonId], payments: [...] }
router.get('/records', requireAuth, asyncHandler(async (req, res) => {
  const courses = await enrolledCourses(req.user.id);
  const [progress, payments, quizzes, passedIds] = await Promise.all([
    Progress.find({ user: req.user.id }),
    Payment.find({ user: req.user.id, status: { $in: ['success', 'failed'] } }).populate('course', 'slug').sort('-createdAt'),
    Quiz.find({ course: { $in: courses.map((c) => c._id) }, published: true }).select('course'),
    QuizAttempt.distinct('quiz', { user: req.user.id, passed: true }),
  ]);
  const slugOf = new Map(courses.map((c) => [c.id, c.slug]));
  const quizzesRequired = {};
  for (const q of quizzes) (quizzesRequired[slugOf.get(q.course.toString())] ??= []).push(q.id);
  const required = new Set(quizzes.map((q) => q.id));
  res.json({
    enrolled: courses.map((c) => c.slug),
    completed: progress.map((p) => p.lessonId),
    quizzesRequired,                                   // { courseSlug: [quizId] } needed for the certificate
    quizzesPassed: passedIds.map(String).filter((id) => required.has(id)),
    payments: payments.filter((p) => p.course).map((p) => ({
      id: p.id, courseSlug: p.course.slug, amount: p.amount, date: p.createdAt, status: p.status, reference: p.reference,
    })),
  });
}));

export default router;
