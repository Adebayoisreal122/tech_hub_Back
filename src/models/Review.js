import mongoose from 'mongoose';

const reviewSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
    rating: { type: Number, required: true, min: 1, max: 5 },
    comment: { type: String, default: '', maxlength: 1000 },
    reply: { text: String, repliedAt: Date }, // instructor reply
  },
  { timestamps: true },
);
reviewSchema.index({ user: 1, course: 1 }, { unique: true }); // one review per student per course

export default mongoose.model('Review', reviewSchema);
