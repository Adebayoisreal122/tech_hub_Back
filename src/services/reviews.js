import Course from '../models/Course.js';
import Review from '../models/Review.js';

/** Keeps the average rating and review count on the course in step with its reviews. */
export async function refreshCourseRating(courseId) {
  const [stats] = await Review.aggregate([
    { $match: { course: courseId } },
    { $group: { _id: null, avg: { $avg: '$rating' }, n: { $sum: 1 } } },
  ]);
  await Course.updateOne({ _id: courseId }, { rating: stats ? Math.round(stats.avg * 10) / 10 : 0, reviews: stats?.n ?? 0 });
}

// Students see "Tolu A." rather than a full name.
export function publicName(name = 'Student') {
  const [first, ...rest] = name.trim().split(/\s+/);
  return rest.length ? `${first} ${rest[rest.length - 1][0].toUpperCase()}.` : first;
}

export const reviewView = (r) => ({
  id: r.id, name: publicName(r.user?.name), rating: r.rating, comment: r.comment, date: r.createdAt,
  reply: r.reply?.text ? { text: r.reply.text, date: r.reply.repliedAt } : null,
});
