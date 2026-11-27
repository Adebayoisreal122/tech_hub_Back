import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    password: { type: String, required: true, select: false },
    role: { type: String, enum: ['student', 'admin'], default: 'student' },
    emailVerified: { type: Boolean, default: false },
    passwordChangedAt: Date, // sessions issued before this moment are rejected
  },
  { timestamps: true },
);

// Shape the frontend expects: { id, name, email, role }
userSchema.methods.toPublic = function () {
  return { id: this.id, name: this.name, email: this.email, role: this.role, emailVerified: this.emailVerified };
};

export default mongoose.model('User', userSchema);
