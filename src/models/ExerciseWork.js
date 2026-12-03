import mongoose from 'mongoose';

// A student's progress on a class exercise: which tasks they ticked, and an optional link or note for the instructor.
const exerciseWorkSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
    lessonId: { type: String, required: true },
    checked: { type: [Number], default: [] },
    submission: { type: String, default: '', maxlength: 500 },
  },
  { timestamps: true },
);
exerciseWorkSchema.index({ user: 1, lessonId: 1 }, { unique: true });

export default mongoose.model('ExerciseWork', exerciseWorkSchema);
