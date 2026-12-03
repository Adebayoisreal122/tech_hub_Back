import mongoose from 'mongoose';

const paymentSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
    reference: { type: String, required: true, unique: true },
    amount: { type: Number, required: true }, // naira
    originalAmount: Number, // price before any coupon
    discount: { type: Number, default: 0 },
    coupon: String,
    currency: { type: String, default: 'NGN' },
    status: { type: String, enum: ['pending', 'success', 'failed', 'refunded'], default: 'pending' },
    channel: String,        // card, bank_transfer... from Paystack, or 'manual' (confirmed by an admin) or 'coupon'
    confirmedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, // the admin, for manual payments
    note: String,
    paidAt: Date,
    refundedAt: Date,
  },
  { timestamps: true },
);

export default mongoose.model('Payment', paymentSchema);
