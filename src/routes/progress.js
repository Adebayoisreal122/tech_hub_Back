import { Router } from 'express';
import { z } from 'zod';
import Course from '../models/Course.js';
import ExerciseWork from '../models/ExerciseWork.js';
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

// PUT /progress/exercise { lessonId, checked: [taskIndex], submission? } saves a student's exercise checklist and link.
router.put('/exercise', requireAuth, asyncHandler(async (req, res) => {
  const data = z.object({
    lessonId: z.string().min(1, 'lessonId is required.'),
    checked: z.array(z.number().int().min(0)).max(50),
    submission: z.string().trim().max(500, 'Keep your link or note under 500 characters.').default(''),
  }).parse(req.body);

  const course = await Course.findOne({ 'modules.lessons.id': data.lessonId });
  if (!course) throw new HttpError(404, 'Class not found.');
  if (!(await hasAccess(req.user.id, course))) throw new HttpError(403, 'Enrol in this course to save your exercise.');
  const lesson = course.modules.flatMap((m) => m.lessons).find((l) => l.id === data.lessonId);
  const taskCount = lesson.exercise?.tasks?.length ?? 0;
  if (!taskCount) throw new HttpError(400, 'This class has no exercise.');

  const checked = [...new Set(data.checked.filter((i) => i < taskCount))].sort((a, b) => a - b);
  const work = await ExerciseWork.findOneAndUpdate(
    { user: req.user._id, lessonId: data.lessonId },
    { course: course._id, checked, submission: data.submission },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  );
  res.json({ lessonId: data.lessonId, checked: work.checked, submission: work.submission });
}));

export default router;
