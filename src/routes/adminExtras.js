import crypto from 'crypto';
import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import Coupon from '../models/Coupon.js';
import ExerciseWork from '../models/ExerciseWork.js';
import Course from '../models/Course.js';
import Quiz from '../models/Quiz.js';
import QuizAttempt from '../models/QuizAttempt.js';
import Payment from '../models/Payment.js';
import Review from '../models/Review.js';
import User from '../models/User.js';
import { requireAdmin, requireAuth } from '../middleware/auth.js';
import { findCourse } from '../services/courseView.js';
import { fulfillPayment } from '../services/enrollment.js';
import { refreshCourseRating } from '../services/reviews.js';
import { asyncHandler, HttpError } from '../utils.js';

const router = Router();
router.use(requireAuth, requireAdmin);

const byId = async (Model, id, label) => {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(404, `${label} not found.`);
  const doc = await Model.findById(id);
  if (!doc) throw new HttpError(404, `${label} not found.`);
  return doc;
};

// --- Approvals: confirm a student's payment, then let them in ---------------------------------

const mainCourse = () => Course.findOne({ type: 'main', published: true }).sort('createdAt');

// GET /admin/approvals?status=pending|rejected. Students who say they have paid are listed first.
router.get('/approvals', asyncHandler(async (req, res) => {
  const status = req.query.status === 'rejected' ? 'rejected' : 'pending';
  const [users, course] = await Promise.all([User.find({ role: 'student', approvalStatus: status }).sort('-createdAt').limit(200), mainCourse()]);
  const rows = users.map((u) => ({
    id: u.id, name: u.name, email: u.email, joined: u.createdAt.toISOString().slice(0, 10), status: u.approvalStatus,
    reason: u.rejectionReason ?? null,
    claim: u.paymentClaim?.note ? { note: u.paymentClaim.note, date: u.paymentClaim.claimedAt } : null,
    suggestedAmount: course?.price ?? 0, courseTitle: course?.title,
  }));
  rows.sort((a, b) => Number(!!b.claim) - Number(!!a.claim));
  res.json(rows);
}));

// Records the payment you confirmed, enrols the student in the main course and opens their portal.
router.post('/approvals/:id/approve', asyncHandler(async (req, res) => {
  const data = z.object({ amount: z.number().min(0).optional(), note: z.string().trim().max(300).optional() }).parse(req.body);
  const user = await byId(User, req.params.id, 'Student');
  if (user.role !== 'student') throw new HttpError(400, 'Only student accounts need approval.');
  if (user.approvalStatus === 'approved') throw new HttpError(409, 'This student is already approved.');
  const course = await mainCourse();
  if (!course) throw new HttpError(404, 'There is no published main course to enrol the student in.');

  const amount = data.amount ?? course.price; // use a lower amount for a discount, or 0 for a free place
  const payment = await Payment.create({
    user: user._id, course: course._id, reference: `MAN-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    amount, originalAmount: course.price, discount: Math.max(0, course.price - amount), confirmedBy: req.user._id, note: data.note,
  });
  await fulfillPayment(payment, { channel: 'manual' }); // enrols the student and sets their account to approved
  res.json({ id: user.id, status: 'approved', reference: payment.reference });
}));

router.post('/approvals/:id/reject', asyncHandler(async (req, res) => {
  const { reason } = z.object({ reason: z.string().trim().min(2, 'Give a short reason.').max(300) }).parse(req.body);
  const user = await byId(User, req.params.id, 'Student');
  if (user.role !== 'student') throw new HttpError(400, 'Only student accounts can be declined.');
  if (user.approvalStatus === 'approved') throw new HttpError(409, 'This student is already approved.');
  await User.updateOne({ _id: user._id }, { approvalStatus: 'rejected', rejectionReason: reason });
  res.json({ id: user.id, status: 'rejected' });
}));

// --- Quizzes ----------------------------------------------------------------------------

const questionZ = z.object({
  text: z.string().trim().min(3, 'Each question needs some text.').max(500),
  options: z.array(z.string().trim().min(1, 'Answer options cannot be empty.').max(200)).min(2, 'Give each question at least 2 options.').max(6),
  correctIndex: z.number().int().min(0),
  explanation: z.string().trim().max(500).default(''),
}).refine((q) => q.correctIndex < q.options.length, { message: 'The correct answer must be one of the options.' });

const quizZ = z.object({
  courseId: z.string().min(1), moduleId: z.string().min(1),
  title: z.string().trim().min(3, 'Give the quiz a title.').max(120),
  passMark: z.number().int().min(1).max(100).default(70),
  questions: z.array(questionZ).min(1, 'Add at least one question.').max(50),
  published: z.boolean().optional(),
});

const quizView = (q, course) => ({
  id: q.id, course: course?.slug, courseTitle: course?.title, moduleId: q.moduleId, title: q.title, passMark: q.passMark,
  published: q.published,
  questions: q.questions.map((x) => ({ text: x.text, options: x.options, correctIndex: x.correctIndex, explanation: x.explanation })),
});

router.get('/quizzes', asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.course) {
    const course = await findCourse(String(req.query.course));
    if (!course) throw new HttpError(404, 'Course not found.');
    filter.course = course._id;
  }
  const quizzes = await Quiz.find(filter).populate('course', 'slug title').sort('createdAt');
  res.json(quizzes.map((q) => quizView(q, q.course)));
}));

router.post('/quizzes', asyncHandler(async (req, res) => {
  const data = quizZ.parse(req.body);
  const course = await findCourse(data.courseId);
  if (!course) throw new HttpError(404, 'Course not found.');
  if (!course.modules.some((m) => m.id === data.moduleId)) throw new HttpError(400, 'That module does not exist in this course.');
  if (await Quiz.exists({ course: course._id, moduleId: data.moduleId })) throw new HttpError(409, 'This module already has a quiz. Edit it instead.');
  const quiz = await Quiz.create({ ...data, course: course._id });
  res.status(201).json(quizView(quiz, course));
}));

router.put('/quizzes/:id', asyncHandler(async (req, res) => {
  const quiz = await byId(Quiz, req.params.id, 'Quiz');
  const data = quizZ.omit({ courseId: true, moduleId: true }).partial().parse(req.body);
  Object.assign(quiz, Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined)));
  await quiz.save();
  res.json(quizView(quiz, await Course.findById(quiz.course, 'slug title')));
}));

router.delete('/quizzes/:id', asyncHandler(async (req, res) => {
  const quiz = await byId(Quiz, req.params.id, 'Quiz');
  await QuizAttempt.deleteMany({ quiz: quiz._id });
  await quiz.deleteOne();
  res.sendStatus(204);
}));

// --- Coupons ----------------------------------------------------------------------------

const toDate = (value) => {
  const d = new Date(value.length === 10 ? `${value}T23:59:59.999Z` : value); // a plain date means "until the end of that day"
  if (Number.isNaN(d.getTime())) throw new HttpError(400, 'Enter a valid expiry date.');
  return d;
};

const couponZ = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{3,20}$/, 'Code must be 3 to 20 letters, numbers, - or _.'),
  type: z.enum(['percent', 'fixed']),
  value: z.number().int().min(1, 'Enter a discount of at least 1.'),
  maxUses: z.number().int().min(1).nullable().optional(),
  expiresAt: z.string().nullable().optional(),
  courseId: z.string().nullable().optional(),
  active: z.boolean().optional(),
}).refine((c) => c.type !== 'percent' || c.value <= 100, { message: 'A percentage discount cannot be more than 100.', path: ['value'] });

const couponView = (c) => ({
  id: c.id, code: c.code, type: c.type, value: c.value, maxUses: c.maxUses ?? null, usedCount: c.usedCount,
  expiresAt: c.expiresAt ?? null, active: c.active, course: c.course?.title ?? null,
});

router.get('/coupons', asyncHandler(async (req, res) => {
  res.json((await Coupon.find().populate('course', 'title').sort('-createdAt')).map(couponView));
}));

router.post('/coupons', asyncHandler(async (req, res) => {
  const data = couponZ.parse(req.body);
  if (await Coupon.exists({ code: data.code })) throw new HttpError(409, 'A coupon with this code already exists.');
  const course = data.courseId ? await findCourse(data.courseId) : null;
  if (data.courseId && !course) throw new HttpError(404, 'Course not found.');
  const coupon = await Coupon.create({
    code: data.code, type: data.type, value: data.value, maxUses: data.maxUses ?? undefined,
    expiresAt: data.expiresAt ? toDate(data.expiresAt) : undefined, course: course?._id, active: data.active ?? true,
  });
  res.status(201).json(couponView(await coupon.populate('course', 'title')));
}));

router.put('/coupons/:id', asyncHandler(async (req, res) => {
  const coupon = await byId(Coupon, req.params.id, 'Coupon');
  const data = z.object({ active: z.boolean().optional(), maxUses: z.number().int().min(1).nullable().optional(), expiresAt: z.string().nullable().optional() }).parse(req.body);
  if (data.active !== undefined) coupon.active = data.active;
  if (data.maxUses !== undefined) coupon.maxUses = data.maxUses ?? undefined;
  if (data.expiresAt !== undefined) coupon.expiresAt = data.expiresAt ? toDate(data.expiresAt) : undefined;
  await coupon.save();
  res.json(couponView(await coupon.populate('course', 'title')));
}));

router.delete('/coupons/:id', asyncHandler(async (req, res) => {
  await (await byId(Coupon, req.params.id, 'Coupon')).deleteOne(); // past payments keep the code they used
  res.sendStatus(204);
}));

// --- Exercise submissions (what students handed in) -----------------------------------------

router.get('/submissions', asyncHandler(async (req, res) => {
  const work = await ExerciseWork.find({ submission: { $ne: '' } }).populate('user', 'name email').sort('-updatedAt').limit(200);
  const courses = await Course.find({ 'modules.lessons.id': { $in: work.map((w) => w.lessonId) } }, 'modules');
  const titles = new Map(courses.flatMap((c) => c.modules.flatMap((m) => m.lessons.map((l) => [l.id, l.title]))));
  res.json(work.map((w) => ({
    id: w.id, student: w.user?.name ?? 'Deleted user', email: w.user?.email, lessonId: w.lessonId, lesson: titles.get(w.lessonId) ?? w.lessonId,
    tasksDone: w.checked.length, submission: w.submission, date: w.updatedAt.toISOString().slice(0, 10),
  })));
}));

// --- Reviews (moderation and replies) -----------------------------------------------------

const reviewView = (r) => ({
  id: r.id, student: r.user?.name ?? 'Deleted user', course: r.course?.title, rating: r.rating, comment: r.comment,
  date: r.createdAt.toISOString().slice(0, 10), reply: r.reply?.text ?? null,
});

router.get('/reviews', asyncHandler(async (req, res) => {
  const reviews = await Review.find().populate('user', 'name').populate('course', 'title').sort('-createdAt').limit(100);
  res.json(reviews.map(reviewView));
}));

router.post('/reviews/:id/reply', asyncHandler(async (req, res) => {
  const { text } = z.object({ text: z.string().trim().min(1, 'Write a reply first.').max(1000) }).parse(req.body);
  const review = await byId(Review, req.params.id, 'Review');
  review.reply = { text, repliedAt: new Date() };
  await review.save();
  res.json({ id: review.id, reply: text });
}));

router.delete('/reviews/:id', asyncHandler(async (req, res) => {
  const review = await byId(Review, req.params.id, 'Review');
  await review.deleteOne();
  await refreshCourseRating(review.course);
  res.sendStatus(204);
}));

export default router;
