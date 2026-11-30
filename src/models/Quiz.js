import mongoose from 'mongoose';

const questionSchema = new mongoose.Schema({
  text: { type: String, required: true },
  options: { type: [String], validate: (v) => v.length >= 2 && v.length <= 6 },
  correctIndex: { type: Number, required: true },
  explanation: { type: String, default: '' },
});

const quizSchema = new mongoose.Schema(
  {
    course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
    moduleId: { type: String, required: true }, // one quiz per course module
    title: { type: String, required: true, trim: true },
    passMark: { type: Number, default: 70, min: 1, max: 100 }, // percent
    questions: [questionSchema],
    published: { type: Boolean, default: true },
  },
  { timestamps: true },
);
quizSchema.index({ course: 1, moduleId: 1 }, { unique: true });

export default mongoose.model('Quiz', quizSchema);
