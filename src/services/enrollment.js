import Coupon from '../models/Coupon.js';
import Enrollment from '../models/Enrollment.js';
import Payment from '../models/Payment.js';
import User from '../models/User.js';

// Paystack amounts are in kobo; we store naira.
export const paymentMatches = (payment, data) =>
  data.currency === payment.currency && Number(data.amount) === Math.round(payment.amount * 100);

/**
 * Marks a payment as paid and enrols the student. Safe to call twice (the verify
 * endpoint and the webhook can race): only the first call changes the payment.
 */
export async function fulfillPayment(payment, data) {
  const paid = await Payment.findOneAndUpdate(
    { _id: payment._id, status: { $in: ['pending', 'failed'] } },
    { status: 'success', channel: data.channel, paidAt: data.paid_at ? new Date(data.paid_at) : new Date() },
    { new: true },
  );
  if (paid) {
    await Enrollment.updateOne(
      { user: payment.user, course: payment.course },
      { $setOnInsert: { payment: payment._id } },
      { upsert: true },
    );
    // A confirmed payment (Paystack or confirmed by an admin) also approves the student's account.
    await User.updateOne({ _id: payment.user }, { approvalStatus: 'approved', $unset: { rejectionReason: 1, paymentClaim: 1 } });
    // Counted here (not at checkout) so abandoned payments never use up a coupon.
    if (paid.coupon) await Coupon.updateOne({ code: paid.coupon }, { $inc: { usedCount: 1 } });
  }
  return Boolean(paid);
}

export async function enrolledCourses(userId) {
  const enrollments = await Enrollment.find({ user: userId }).populate('course');
  return enrollments.map((e) => e.course).filter(Boolean);
}
