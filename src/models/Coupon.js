import mongoose from 'mongoose';

const couponSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    type: { type: String, enum: ['percent', 'fixed'], required: true },
    value: { type: Number, required: true, min: 1 }, // percent (1-100) or naira
    maxUses: { type: Number, min: 1 },               // empty = unlimited
    usedCount: { type: Number, default: 0 },
    expiresAt: Date,
    course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course' }, // empty = any course
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);

export default mongoose.model('Coupon', couponSchema);
