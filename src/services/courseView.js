import mongoose from 'mongoose';
import Course from '../models/Course.js';
import { enrolledCourses } from './enrollment.js';

// Finds a course by the frontend's short id (c1), its slug, or its Mongo _id.
export async function findCourse(idOrSlug) {
  const filters = [{ code: idOrSlug }, { slug: idOrSlug }];
  if (mongoose.isValidObjectId(idOrSlug)) filters.push({ _id: idOrSlug });
  return Course.findOne({ $or: filters });
}

// Main course: enrolled in it. Bonus course: enrolled in any main course.
export async function hasAccess(userId, course) {
  if (!userId) return false;
  const mine = await enrolledCourses(userId);
  return course.type === 'bonus'
    ? mine.some((c) => c.type === 'main')
    : mine.some((c) => c.id === course.id);
}

/** Same shape as the frontend's Course type. Paid content (videos, notes, exercises, bonusUrl) is only included when allowed. */
export function toClient(course, { access = false } = {}) {
  const c = course.toObject();
  return {
    id: c.code ?? String(c._id), slug: c.slug, title: c.title, tagline: c.tagline, description: c.description,
    category: c.category, level: c.level, price: c.price, duration: c.duration, rating: c.rating,
    reviews: c.reviews, students: c.students, type: c.type, instructor: c.instructor,
    learn: c.learn, requirements: c.requirements, published: c.published,
    bonusUrl: access ? c.bonusUrl : undefined,
    modules: c.modules.map((m) => ({
      id: m.id, title: m.title,
      lessons: m.lessons.map((l) => {
        const open = access || l.free; // class content is only sent to enrolled students (and free preview classes)
        return {
          id: l.id, title: l.title, duration: l.duration, free: !!l.free, section: l.section, objectives: l.objectives,
          videoUrl: open ? l.videoUrl : undefined,
          notes: open ? l.notes : undefined,
          watch: open ? l.watch : undefined,
          exercise: open ? l.exercise : undefined,
        };
      }),
    })),
  };
}
