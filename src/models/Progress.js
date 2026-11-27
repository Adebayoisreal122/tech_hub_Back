import mongoose from 'mongoose';

const progressSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
    lessonId: { type: String, required: true },
  },
  { timestamps: true },
);
progressSchema.index({ user: 1, lessonId: 1 }, { unique: true });

export default mongoose.model('Progress', progressSchema);
