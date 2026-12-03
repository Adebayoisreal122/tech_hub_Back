import mongoose from 'mongoose';

const watchSchema = new mongoose.Schema({ label: String, query: String, url: String }, { _id: false }); // recommended videos (a YouTube search or a direct link)
const exerciseSchema = new mongoose.Schema({ title: String, instructions: String, tasks: [String] }, { _id: false });

const lessonSchema = new mongoose.Schema(
  {
    id: { type: String, required: true }, title: { type: String, required: true }, duration: { type: String, default: '' },
    videoUrl: String, free: { type: Boolean, default: false },
    section: String,         // e.g. "Week 2 · HTML basics"
    objectives: [String],
    notes: String,           // class notes (simple markdown)
    watch: { type: [watchSchema], default: undefined },
    exercise: { type: exerciseSchema, default: undefined },
  },
  { _id: false },
);
const moduleSchema = new mongoose.Schema(
  { id: { type: String, required: true }, title: { type: String, required: true }, lessons: [lessonSchema] },
  { _id: false },
);

const courseSchema = new mongoose.Schema(
  {
    code: { type: String, unique: true, sparse: true }, // short id the frontend already uses (c1, b1...)
    slug: { type: String, required: true, unique: true },
    title: { type: String, required: true, trim: true },
    tagline: { type: String, default: '' },
    description: { type: String, default: '' },
    category: { type: String, default: 'Web Development' },
    level: { type: String, enum: ['Beginner', 'Intermediate', 'Advanced'], default: 'Beginner' },
    price: { type: Number, min: 0, default: 0 }, // in naira
    duration: { type: String, default: '' },
    rating: { type: Number, default: 0 },
    reviews: { type: Number, default: 0 },
    students: { type: Number, default: 0 },
    type: { type: String, enum: ['main', 'bonus'], default: 'main' },
    bonusUrl: String,
    instructor: { type: String, default: 'Isrealight Tech Hub' },
    learn: [String],
    requirements: [String],
    modules: [moduleSchema],
    published: { type: Boolean, default: true },
  },
  { timestamps: true },
);
courseSchema.index({ 'modules.lessons.id': 1 });

export default mongoose.model('Course', courseSchema);
