import crypto from 'crypto';
import { config } from '../config.js';
import { HttpError } from '../utils.js';

const BASE = 'https://api.paystack.co';

async function call(path, { method = 'GET', body } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: { Authorization: `Bearer ${config.paystackSecret}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.status === false) throw new HttpError(502, json.message || 'Paystack could not process the request.');
  return json.data;
}

export const initializeTransaction = (payload) => call('/transaction/initialize', { method: 'POST', body: payload });
export const verifyTransaction = (reference) => call(`/transaction/verify/${encodeURIComponent(reference)}`);
export const refundTransaction = (reference) => call('/refund', { method: 'POST', body: { transaction: reference } });

// Paystack signs the raw request body with your secret key (HMAC SHA512) in x-paystack-signature.
export function isValidSignature(rawBody, signature) {
  if (!signature || !Buffer.isBuffer(rawBody)) return false;
  const expected = crypto.createHmac('sha512', config.paystackSecret).update(rawBody).digest('hex');
  const a = Buffer.from(expected);
  const b = Buffer.from(String(signature));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
