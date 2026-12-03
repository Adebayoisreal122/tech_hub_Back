// `npm run seed` adds the starter courses and quizzes that are missing (existing ones are left untouched).
// `npm run seed -- --reset` overwrites them with the starter content (use this after updating the curriculum).
import { readFileSync } from 'fs';
import mongoose from 'mongoose';
import { config } from './config.js';
import Course from './models/Course.js';
import Quiz from './models/Quiz.js';

const read = (name) => JSON.parse(readFileSync(new URL(`./seed-data/${name}`, import.meta.url), 'utf8'));
const curriculum = read('curriculum.json');
const quizzes = read('quizzes.json');

// The slug stays the same even though the course is now called "Web Development: Beginner to Professional",
// so existing links, enrolments and payments keep working.
const main = {
  code: 'c1', slug: 'full-stack-web-development', type: 'main', category: 'Web Development', level: 'Beginner',
  price: 75000, instructor: 'Isreal Adebayo', ...curriculum,
};

const bonus = [
  ['3d-animation-blender', '3D Animation and Design with Blender', '3D & Animation', 'Model, texture and animate your first 3D scenes.'],
  ['cybersecurity-fundamentals', 'Cybersecurity Fundamentals', 'Cybersecurity', 'Learn how attacks work and how to defend web apps and networks.'],
  ['ui-ux-design-figma', 'UI/UX Design with Figma', 'Design', 'Design clean interfaces and hand them off to developers.'],
  ['video-editing-motion', 'Video Editing and Motion Graphics', 'Creative', 'Cut, colour and animate videos for brands and social media.'],
].map(([slug, title, category, tagline], i) => ({
  code: `b${i + 1}`, slug, title, category, tagline, type: 'bonus', level: 'Beginner', price: 0, duration: 'Self-paced',
  description: `${tagline} Bonus courses are included free for every Web Development student and open through a private link.`,
  bonusUrl: 'https://example.com/replace-with-your-link', // replace via PUT /api/admin/courses/:id
  learn: ['Follow the full course through the bonus link', 'Practise with guided projects'],
  requirements: ['Enrol in the Web Development course to unlock'], modules: [],
}));

await mongoose.connect(config.mongoUri);
const reset = process.argv.includes('--reset');
for (const course of [main, ...bonus]) {
  await Course.updateOne({ slug: course.slug }, reset ? { $set: course } : { $setOnInsert: course }, { upsert: true });
}

const mainCourse = await Course.findOne({ slug: main.slug });
if (reset) {
  // Remove quizzes (and their attempts) for modules that no longer exist, so they cannot block certificates.
  const stale = await Quiz.find({ course: mainCourse._id, moduleId: { $nin: main.modules.map((m) => m.id) } }, '_id');
  if (stale.length) {
    const { default: QuizAttempt } = await import('./models/QuizAttempt.js');
    await QuizAttempt.deleteMany({ quiz: { $in: stale.map((q) => q._id) } });
    await Quiz.deleteMany({ _id: { $in: stale.map((q) => q._id) } });
  }
}
for (const quiz of quizzes) {
  const filter = { course: mainCourse._id, moduleId: quiz.moduleId };
  await Quiz.updateOne(filter, reset ? { $set: quiz } : { $setOnInsert: quiz }, { upsert: true });
}
console.log(`Seeded ${1 + bonus.length} courses and ${quizzes.length} quizzes${reset ? ' (reset)' : ''}.`);
await mongoose.disconnect();
