// `npm run seed` adds the starter courses that are missing (existing ones are left untouched).
// `npm run seed -- --reset` overwrites them with the starter content.
import { readFileSync } from 'fs';
import mongoose from 'mongoose';
import { config } from './config.js';
import Course from './models/Course.js';
import Quiz from './models/Quiz.js';

const L = (id, title, duration, free = false) => ({ id, title, duration, free });

const main = {
  code: 'c1', slug: 'full-stack-web-development', type: 'main', title: 'Full-Stack Web Development',
  tagline: 'From your first HTML page to a deployed React, Next.js and Node.js application.',
  description: 'A complete, project-based path to becoming a job-ready web developer. You will build real applications with the same tools used by professional teams, and finish with a portfolio and a verified certificate.',
  category: 'Web Development', level: 'Beginner', price: 75000, duration: '24 hours', instructor: 'Isreal Adebayo',
  learn: [
    'Build responsive websites with HTML, CSS and Tailwind CSS', 'Write modern JavaScript and TypeScript with confidence',
    'Create fast front ends with React and Next.js', 'Design REST APIs with Node.js, Express and MongoDB',
    'Add login, payments and admin dashboards to an app', 'Deploy your projects and present them in a portfolio',
  ],
  requirements: ['A laptop or desktop computer', 'Internet access', 'No coding experience needed'],
  modules: [
    { id: 'm1', title: 'Foundations', lessons: [L('l1', 'How the web works', '12 min', true), L('l2', 'HTML essentials', '28 min', true), L('l3', 'CSS, Flexbox and Grid', '35 min')] },
    { id: 'm2', title: 'JavaScript and TypeScript', lessons: [L('l4', 'JavaScript fundamentals', '42 min'), L('l5', 'The DOM and async code', '38 min'), L('l6', 'TypeScript basics', '30 min')] },
    { id: 'm3', title: 'React and Next.js', lessons: [L('l7', 'Components, props and hooks', '45 min'), L('l8', 'Next.js App Router', '40 min'), L('l9', 'Styling with Tailwind CSS', '33 min')] },
    { id: 'm4', title: 'Backend and deployment', lessons: [L('l10', 'Node.js and Express APIs', '44 min'), L('l11', 'MongoDB and authentication', '47 min'), L('l12', 'Deploying to production', '26 min')] },
  ],
};

const bonus = [
  ['3d-animation-blender', '3D Animation and Design with Blender', '3D & Animation', 'Model, texture and animate your first 3D scenes.'],
  ['cybersecurity-fundamentals', 'Cybersecurity Fundamentals', 'Cybersecurity', 'Learn how attacks work and how to defend web apps and networks.'],
  ['ui-ux-design-figma', 'UI/UX Design with Figma', 'Design', 'Design clean interfaces and hand them off to developers.'],
  ['video-editing-motion', 'Video Editing and Motion Graphics', 'Creative', 'Cut, colour and animate videos for brands and social media.'],
].map(([slug, title, category, tagline], i) => ({
  code: `b${i + 1}`, slug, title, category, tagline, type: 'bonus', level: 'Beginner', price: 0, duration: 'Self-paced',
  description: `${tagline} Bonus courses are included free for every Full-Stack Web Development student and open through a private link.`,
  bonusUrl: 'https://example.com/replace-with-your-link', // replace via PUT /api/admin/courses/:id
  learn: ['Follow the full course through the bonus link', 'Practise with guided projects'],
  requirements: ['Enrol in Full-Stack Web Development to unlock'], modules: [],
}));

await mongoose.connect(config.mongoUri);
const reset = process.argv.includes('--reset');
for (const course of [main, ...bonus]) {
  await Course.updateOne({ slug: course.slug }, reset ? { $set: course } : { $setOnInsert: course }, { upsert: true });
}
const mainCourse = await Course.findOne({ slug: main.slug });
const quizzes = JSON.parse(readFileSync(new URL('./seed-data/quizzes.json', import.meta.url), 'utf8'));
for (const quiz of quizzes) {
  const filter = { course: mainCourse._id, moduleId: quiz.moduleId };
  await Quiz.updateOne(filter, reset ? { $set: quiz } : { $setOnInsert: quiz }, { upsert: true });
}
console.log(`Seeded ${1 + bonus.length} courses and ${quizzes.length} quizzes${reset ? ' (reset)' : ''}.`);
await mongoose.disconnect();
