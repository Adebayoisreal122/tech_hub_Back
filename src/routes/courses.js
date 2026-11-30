import { Router } from 'express';
import { z } from 'zod';
import Course from '../models/Course.js';
import Review from '../models/Review.js';
import { optionalAuth, requireAuth } from '../middleware/auth.js';
import { refreshCourseRating, reviewView } from '../services/reviews.js';
import { findCourse, hasAccess, toClient } from '../services/courseView.js';
import { asyncHandler, HttpError } from '../utils.js';

const router = Router();

router.get('/', asyncHandler(async (req, res) => {
  const courses = await Course.find({ published: true }).sort({ type: 1, createdAt: 1 });
  res.json(courses.map((c) => toClient(c)));
}));

router.get('/:slug', optionalAuth, asyncHandler(async (req, res) => {
  const course = await findCourse(req.params.slug);
  if (!course || (!course.published && req.user?.role !== 'admin')) throw new HttpError(404, 'Course not found.');
  const access = req.user?.role === 'admin' || (await hasAccess(req.user?.id, course));
  res.json(toClient(course, { access }));
}));

// --- Reviews ---------------------------------------------------------------------------

async function reviewableCourse(slug) {
  const course = await findCourse(slug);
  if (!course || !course.published || course.type !== 'main') throw new HttpError(404, 'Course not found.');
  return course;
}

// Public. If a student is logged in, also says whether they may review and returns their own review.
router.get('/:slug/reviews', optionalAuth, asyncHandler(async (req, res) => {
  const course = await reviewableCourse(req.params.slug);
  const reviews = await Review.find({ course: course._id }).sort('-createdAt').limit(50).populate('user', 'name');
  const mine = req.user ? reviews.find((r) => r.user?.id === req.user.id) ?? (await Review.findOne({ course: course._id, user: req.user._id }).populate('user', 'name')) : null;
  res.json({
    average: course.rating, count: course.reviews,
    canReview: !!req.user && (await hasAccess(req.user.id, course)),
    mine: mine ? reviewView(mine) : null,
    reviews: reviews.map(reviewView),
  });
}));

// Only enrolled students can review. Posting again edits their existing review.
router.post('/:slug/reviews', requireAuth, asyncHandler(async (req, res) => {
  const course = await reviewableCourse(req.params.slug);
  if (!(await hasAccess(req.user.id, course))) throw new HttpError(403, 'Only enrolled students can review this course.');
  const data = z.object({
    rating: z.number().int().min(1, 'Choose a rating from 1 to 5.').max(5, 'Choose a rating from 1 to 5.'),
    comment: z.string().trim().max(1000, 'Keep your review under 1000 characters.').default(''),
  }).parse(req.body);

  const review = await Review.findOneAndUpdate(
    { user: req.user._id, course: course._id }, data, { upsert: true, new: true, setDefaultsOnInsert: true },
  ).populate('user', 'name');
  await refreshCourseRating(course._id);
  res.json(reviewView(review));
}));

router.delete('/:slug/reviews', requireAuth, asyncHandler(async (req, res) => {
  const course = await reviewableCourse(req.params.slug);
  await Review.deleteOne({ user: req.user._id, course: course._id });
  await refreshCourseRating(course._id);
  res.sendStatus(204);
}));

export default router;
