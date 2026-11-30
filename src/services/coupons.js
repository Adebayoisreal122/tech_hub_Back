import Coupon from '../models/Coupon.js';
import Payment from '../models/Payment.js';
import { HttpError } from '../utils.js';

/** Works out the price after a coupon, or throws a message the student can act on. The price is always recomputed on the server. */
export async function priceWithCoupon(course, rawCode, userId) {
  const base = { originalAmount: course.price, discount: 0, amount: course.price, code: undefined };
  if (!rawCode || !String(rawCode).trim()) return base;

  const code = String(rawCode).trim().toUpperCase();
  const coupon = await Coupon.findOne({ code });
  const fail = (message) => new HttpError(400, message);
  if (!coupon || !coupon.active) throw fail('This coupon code is not valid.');
  if (coupon.expiresAt && coupon.expiresAt < new Date()) throw fail('This coupon has expired.');
  if (coupon.maxUses && coupon.usedCount >= coupon.maxUses) throw fail('This coupon has reached its usage limit.');
  if (coupon.course && coupon.course.toString() !== course.id) throw fail('This coupon does not apply to this course.');
  if (await Payment.exists({ user: userId, coupon: code, status: 'success' })) throw fail('You have already used this coupon.');

  const discount = coupon.type === 'percent'
    ? Math.round((course.price * coupon.value) / 100)
    : Math.min(coupon.value, course.price);
  return { originalAmount: course.price, discount, amount: course.price - discount, code };
}
