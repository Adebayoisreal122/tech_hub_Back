import { Router } from 'express';
import { z } from 'zod';
import Course from '../models/Course.js';
import Progress from '../models/Progress.js';
import { requireAuth } from '../middleware/auth.js';
import { hasAccess } from '../services/courseView.js';
import { asyncHandler, HttpError } from '../utils.js';

const router = Router();

// Toggles a lesson between completed and not completed.
router.post('/', requireAuth, asyncHandler(async (req, res) => {
  const { lessonId } = z.object({ lessonId: z.string().min(1, 'lessonId is required.') }).parse(req.body);
  const course = await Course.findOne({ 'modules.lessons.id': lessonId });
  if (!course) throw new HttpError(404, 'Lesson not found.');
  if (!(await hasAccess(req.user.id, course))) throw new HttpError(403, 'Enrol in this course to track progress.');

  const removed = await Progress.findOneAndDelete({ user: req.user.id, lessonId });
  if (!removed) await Progress.create({ user: req.user.id, course: course.id, lessonId });
  res.json({ lessonId, completed: !removed });
}));

export default router;
