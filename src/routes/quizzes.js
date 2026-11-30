import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import Quiz from '../models/Quiz.js';
import QuizAttempt from '../models/QuizAttempt.js';
import { requireAuth } from '../middleware/auth.js';
import { findCourse, hasAccess } from '../services/courseView.js';
import { asyncHandler, HttpError } from '../utils.js';

const router = Router();
router.use(requireAuth);

const canTake = async (user, course) => user.role === 'admin' || (await hasAccess(user.id, course));

async function loadQuiz(req) {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'Quiz not found.');
  const quiz = await Quiz.findById(req.params.id).populate('course');
  if (!quiz || !quiz.published || !quiz.course) throw new HttpError(404, 'Quiz not found.');
  if (!(await canTake(req.user, quiz.course))) throw new HttpError(403, 'Enrol in this course to take its quizzes.');
  return quiz;
}

// GET /quizzes?course=<slug>  -> one entry per module quiz, with the student's best result
router.get('/', asyncHandler(async (req, res) => {
  const course = await findCourse(String(req.query.course || ''));
  if (!course) throw new HttpError(404, 'Course not found.');
  if (!(await canTake(req.user, course))) throw new HttpError(403, 'Enrol in this course to take its quizzes.');

  const quizzes = await Quiz.find({ course: course._id, published: true });
  const stats = await QuizAttempt.aggregate([
    { $match: { user: req.user._id, quiz: { $in: quizzes.map((q) => q._id) } } },
    { $group: { _id: '$quiz', best: { $max: '$score' }, passed: { $max: { $cond: ['$passed', 1, 0] } } } },
  ]);
  const byQuiz = new Map(stats.map((s) => [String(s._id), s]));
  const order = (q) => course.modules.findIndex((m) => m.id === q.moduleId);
  res.json(quizzes.sort((a, b) => order(a) - order(b)).map((q) => ({
    id: q.id, moduleId: q.moduleId, title: q.title, passMark: q.passMark, questionCount: q.questions.length,
    best: byQuiz.get(q.id)?.best ?? null, passed: byQuiz.get(q.id)?.passed === 1,
  })));
}));

// GET /quizzes/:id -> questions WITHOUT the answers
router.get('/:id', asyncHandler(async (req, res) => {
  const quiz = await loadQuiz(req);
  res.json({ id: quiz.id, title: quiz.title, passMark: quiz.passMark, questions: quiz.questions.map((q) => ({ text: q.text, options: q.options })) });
}));

// POST /quizzes/:id/attempts { answers: [optionIndex | null, ...] } -> graded on the server
router.post('/:id/attempts', asyncHandler(async (req, res) => {
  const quiz = await loadQuiz(req);
  const { answers } = z.object({ answers: z.array(z.number().int().nullable()) }).parse(req.body);
  if (answers.length !== quiz.questions.length) throw new HttpError(400, 'Answer every question before submitting.');

  const marks = quiz.questions.map((q, i) => answers[i] === q.correctIndex);
  const correct = marks.filter(Boolean).length;
  const score = Math.round((correct / quiz.questions.length) * 100);
  const passed = score >= quiz.passMark;
  await QuizAttempt.create({ user: req.user.id, quiz: quiz.id, score, correct, total: marks.length, passed });

  res.json({
    score, correct, total: marks.length, passed, passMark: quiz.passMark,
    // Right answers and explanations are only revealed after passing, so a failed attempt cannot be used to read the key.
    results: quiz.questions.map((q, i) => ({
      isCorrect: marks[i],
      ...(passed ? { correctIndex: q.correctIndex, explanation: q.explanation } : {}),
    })),
  });
}));

export default router;
