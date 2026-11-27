import { Router } from 'express';
import Course from '../models/Course.js';
import { optionalAuth } from '../middleware/auth.js';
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

export default router;
