import { Router } from 'express';
import { z } from 'zod';
import Course from '../models/Course.js';
import Enrollment from '../models/Enrollment.js';
import Payment from '../models/Payment.js';
import Progress from '../models/Progress.js';
import User from '../models/User.js';
import { requireAdmin, requireAuth } from '../middleware/auth.js';
import { findCourse, toClient } from '../services/courseView.js';
import { refundTransaction } from '../services/paystack.js';
import { asyncHandler, HttpError, slugify } from '../utils.js';

const router = Router();
router.use(requireAuth, requireAdmin);

const url = z.string().url().or(z.literal(''));
const watchZ = z.object({ label: z.string().min(1), query: z.string().optional(), url: z.string().url().optional() });
const exerciseZ = z.object({ title: z.string().min(1), instructions: z.string().default(''), tasks: z.array(z.string().min(1)).max(20) });
const lessonZ = z.object({
  id: z.string().min(1), title: z.string().min(1), duration: z.string().default(''),
  videoUrl: url.optional(), free: z.boolean().optional(),
  section: z.string().optional(), objectives: z.array(z.string()).optional(), notes: z.string().max(30000).optional(),
  watch: z.array(watchZ).optional(), exercise: exerciseZ.optional(),
});
const moduleZ = z.object({ id: z.string().min(1), title: z.string().min(1), lessons: z.array(lessonZ) });
const courseZ = z.object({
  title: z.string().trim().min(3, 'Title must be at least 3 characters.').max(120),
  tagline: z.string().trim().max(200).optional(),
  description: z.string().trim().max(5000).optional(),
  category: z.string().trim().min(2).default('Web Development'),
  level: z.enum(['Beginner', 'Intermediate', 'Advanced']).default('Beginner'),
  price: z.coerce.number().min(0).default(0),
  duration: z.string().optional(),
  type: z.enum(['main', 'bonus']).default('main'),
  bonusUrl: url.optional(),
  instructor: z.string().optional(),
  learn: z.array(z.string()).optional(),
  requirements: z.array(z.string()).optional(),
  modules: z.array(moduleZ).optional(),
  published: z.boolean().optional(),
});

// Lesson ids are used for progress tracking, so they must be unique across all courses.
async function assertLessonIdsFree(modules = [], courseId) {
  const ids = modules.flatMap((m) => m.lessons.map((l) => l.id));
  if (new Set(ids).size !== ids.length) throw new HttpError(400, 'Lesson ids must be unique.');
  const clash = ids.length && (await Course.findOne({ _id: { $ne: courseId }, 'modules.lessons.id': { $in: ids } }));
  if (clash) throw new HttpError(409, `A lesson id is already used in "${clash.title}".`);
}

async function uniqueSlug(title) {
  const base = slugify(title) || 'course';
  let slug = base;
  for (let n = 2; await Course.exists({ slug }); n++) slug = `${base}-${n}`;
  return slug;
}

router.get('/stats', asyncHandler(async (req, res) => {
  const [revenue, students, courses, payments] = await Promise.all([
    Payment.aggregate([{ $match: { status: 'success' } }, { $group: { _id: null, total: { $sum: '$amount' } } }]),
    User.countDocuments({ role: 'student' }),
    Course.countDocuments(),
    Payment.countDocuments({ status: { $in: ['success', 'failed'] } }),
  ]);
  res.json({ revenue: revenue[0]?.total ?? 0, students, courses, payments });
}));

router.get('/students', asyncHandler(async (req, res) => {
  const users = await User.find({ role: 'student' }).sort('-createdAt').limit(200);
  const main = await Course.findOne({ type: 'main', published: true }).sort('createdAt');
  const total = main ? main.modules.reduce((n, m) => n + m.lessons.length, 0) : 0;
  const counts = await Progress.aggregate([
    { $match: { user: { $in: users.map((u) => u._id) } } },
    { $group: { _id: '$user', done: { $sum: 1 } } },
  ]);
  const done = new Map(counts.map((c) => [String(c._id), c.done]));
  res.json(users.map((u) => ({
    id: u.id, name: u.name, email: u.email, joined: u.createdAt.toISOString().slice(0, 10),
    progress: total ? Math.min(100, Math.round(((done.get(u.id) ?? 0) / total) * 100)) : 0,
  })));
}));

router.get('/payments', asyncHandler(async (req, res) => {
  const payments = await Payment.find({ status: { $ne: 'pending' } })
    .populate('user', 'name email').populate('course', 'title').sort('-createdAt').limit(100);
  res.json(payments.map((p) => ({
    id: p.id, student: p.user?.name ?? 'Deleted user', email: p.user?.email, course: p.course?.title,
    amount: p.amount, date: p.createdAt.toISOString().slice(0, 10), status: p.status, reference: p.reference, method: p.channel,
  })));
}));

router.post('/payments/:id/refund', asyncHandler(async (req, res) => {
  const payment = await Payment.findById(req.params.id);
  if (!payment) throw new HttpError(404, 'Payment not found.');
  if (payment.status !== 'success') throw new HttpError(400, 'Only successful payments can be refunded.');
  // Paystack refunds only apply to Paystack payments. Manual (bank transfer) and coupon enrolments are refunded outside the app.
  if (!['manual', 'coupon'].includes(payment.channel)) await refundTransaction(payment.reference); // Paystack processes it asynchronously
  payment.status = 'refunded';
  payment.refundedAt = new Date();
  await payment.save();
  await Enrollment.deleteOne({ user: payment.user, course: payment.course });
  res.json({ id: payment.id, status: payment.status });
}));

router.get('/courses', asyncHandler(async (req, res) => {
  const courses = await Course.find().sort({ type: 1, createdAt: 1 });
  const enrolled = await Enrollment.aggregate([{ $group: { _id: '$course', n: { $sum: 1 } } }]);
  const counts = new Map(enrolled.map((e) => [String(e._id), e.n]));
  res.json(courses.map((c) => ({ ...toClient(c, { access: true }), students: counts.get(c.id) ?? 0 })));
}));

router.post('/courses', asyncHandler(async (req, res) => {
  const data = courseZ.parse(req.body);
  await assertLessonIdsFree(data.modules);
  const course = await Course.create({ ...data, slug: await uniqueSlug(data.title) });
  res.status(201).json(toClient(course, { access: true }));
}));

router.put('/courses/:id', asyncHandler(async (req, res) => {
  const course = await findCourse(req.params.id);
  if (!course) throw new HttpError(404, 'Course not found.');
  const data = courseZ.partial().parse(req.body);
  await assertLessonIdsFree(data.modules, course.id);
  Object.assign(course, Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined)));
  await course.save();
  res.json(toClient(course, { access: true }));
}));

router.delete('/courses/:id', asyncHandler(async (req, res) => {
  const course = await findCourse(req.params.id);
  if (!course) throw new HttpError(404, 'Course not found.');
  if (await Enrollment.exists({ course: course.id })) {
    throw new HttpError(409, 'This course has enrolled students. Unpublish it instead of deleting it.');
  }
  await course.deleteOne();
  res.sendStatus(204);
}));

export default router;
