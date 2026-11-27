import nodemailer from 'nodemailer';
import { config } from '../config.js';

const { host, port, user, pass } = config.smtp;
const transport = host
  ? nodemailer.createTransport({ host, port, secure: port === 465, auth: user ? { user, pass } : undefined })
  : null;

export async function sendEmail({ to, subject, html, text }) {
  if (!transport) {
    // Development fallback: no SMTP configured, so print the email (and its link) to the terminal.
    console.log(`\n[email not sent: SMTP is not configured]\nTo: ${to}\nSubject: ${subject}\n${text}\n`);
    return;
  }
  await transport.sendMail({ from: config.emailFrom, to, subject, html, text });
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function template({ heading, intro, button, url, outro }) {
  const html = `<!doctype html><html><body style="margin:0;background:#FFF8EC;font-family:Arial,Helvetica,sans-serif;color:#081730">
<div style="max-width:520px;margin:0 auto;padding:32px 20px">
  <p style="font-size:18px;font-weight:bold;margin:0 0 24px">Isrealight<span style="color:#F97316"> Tech Hub</span></p>
  <div style="background:#ffffff;border:1px solid #D6E2F3;border-radius:14px;padding:28px">
    <h1 style="font-size:22px;margin:0 0 12px">${esc(heading)}</h1>
    <p style="font-size:15px;line-height:1.6;margin:0 0 20px">${esc(intro)}</p>
    <a href="${esc(url)}" style="display:inline-block;background:#F97316;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:10px">${esc(button)}</a>
    <p style="font-size:13px;line-height:1.6;color:#234E8C;margin:24px 0 0">Button not working? Copy this link into your browser:<br><span style="word-break:break-all">${esc(url)}</span></p>
    <p style="font-size:13px;line-height:1.6;color:#3F6FB5;margin:16px 0 0">${esc(outro)}</p>
  </div>
</div></body></html>`;
  const text = `${heading}\n\n${intro}\n\n${button}: ${url}\n\n${outro}`;
  return { html, text };
}

export function sendVerificationEmail(user, token) {
  const url = `${config.frontendUrl}/verify-email?token=${token}`;
  return sendEmail({
    to: user.email,
    subject: 'Confirm your email for Isrealight Tech Hub',
    ...template({
      heading: 'Confirm your email address',
      intro: `Hi ${user.name}, confirm your email to enrol in courses and receive your payment receipts. This link works for 24 hours.`,
      button: 'Confirm email', url,
      outro: 'If you did not create this account, you can ignore this email.',
    }),
  });
}

export function sendPasswordResetEmail(user, token) {
  const url = `${config.frontendUrl}/reset-password?token=${token}`;
  return sendEmail({
    to: user.email,
    subject: 'Reset your Isrealight Tech Hub password',
    ...template({
      heading: 'Reset your password',
      intro: `Hi ${user.name}, we received a request to reset your password. This link works for 1 hour and can be used once.`,
      button: 'Choose a new password', url,
      outro: 'If you did not ask for this, ignore this email. Your password will not change.',
    }),
  });
}
