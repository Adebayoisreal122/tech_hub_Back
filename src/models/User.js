import mongoose from 'mongoose';
import { config } from '../config.js';

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    password: { type: String, required: true, select: false },
    role: { type: String, enum: ['student', 'admin'], default: 'student' },
    emailVerified: { type: Boolean, default: false },
    // Existing accounts have no value here, so they stay 'approved'. New students are set to 'pending' on registration.
    approvalStatus: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'approved' },
    rejectionReason: String,
    paymentClaim: { note: String, claimedAt: Date }, // "I have paid" message from the student
    passwordChangedAt: Date, // sessions issued before this moment are rejected
  },
  { timestamps: true },
);

// Shape the frontend expects: { id, name, email, role }
userSchema.methods.toPublic = function () {
  return {
    id: this.id, name: this.name, email: this.email, role: this.role, emailVerified: this.emailVerified,
    needsEmailVerification: config.requireEmailVerification && !this.emailVerified,
    status: this.role === 'admin' ? 'approved' : this.approvalStatus,
    rejectionReason: this.approvalStatus === 'rejected' ? this.rejectionReason : undefined,
  };
};

export default mongoose.model('User', userSchema);
