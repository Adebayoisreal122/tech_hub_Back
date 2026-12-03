# Isrealight Tech Hub API

Node.js + Express + MongoDB (Mongoose). Matches the Next.js frontend in `isrealight-tech-hub`.

## Setup
```bash
npm install
cp .env.example .env      # fill in MONGODB_URI, JWT_SECRET, PAYSTACK_SECRET_KEY, ADMIN_PASSWORD
npm run seed              # adds the main course, 4 bonus courses and a sample quiz for each module (safe to re-run)
npm run create-admin      # creates adebayooluwaferanmi112@gmail.com as admin
npm run dev               # http://localhost:5000/api
```
In the frontend `.env.local`: `NEXT_PUBLIC_API_URL=http://localhost:5000/api` and `NEXT_PUBLIC_DEMO_MODE=false`.

## Admin account
`/auth/register` refuses `ADMIN_EMAIL`, so nobody can claim the admin account by signing up first. Create it with `npm run create-admin`, then log in on the normal `/login` page. The frontend sends admins to `/admin`.

## Student approval and manual payments
New students do not need to confirm an email. Instead:
1. They register and log in. Until approved they only see a "waiting for approval" screen with your bank details, the amount, and an "I have paid" form (or a link to pay by card with Paystack).
2. You check that the money arrived, open **Admin > Approvals**, and click **Approve and enrol**. This records the payment (with the amount you received), enrols the student in the main course, and opens their portal. You can **Decline** with a reason instead.
3. A successful Paystack payment approves the student automatically, because Paystack has already confirmed the money.

Settings in `.env`: `REQUIRE_APPROVAL` (default `true`; set `false` to let everyone straight in), `BANK_NAME`, `BANK_ACCOUNT_NAME`, `BANK_ACCOUNT_NUMBER` and `PAYMENT_NOTE` (shown to students). Manual payments appear in payment history and revenue with the method `manual`. Refunding one marks it refunded and removes the enrolment, but you must return the money yourself because Paystack is not involved. Existing accounts are treated as approved, so nobody already registered is locked out.

## Email verification and password reset
- **Email confirmation is off by default** (`REQUIRE_EMAIL_VERIFICATION=false`), so new students are not sent anything. Set it to `true` (and configure SMTP) to bring it back: students can then browse but cannot pay until they confirm. See the next section for how new students get in without email.
- Reset links are single use and expire in 1 hour. A successful reset signs out every existing session and also confirms the email address.
- **Password reset still needs email.** Without SMTP the forgot-password page tells students to contact you. An admin-side password reset is not built yet.
- Tokens are stored as SHA-256 hashes and expire automatically (MongoDB TTL index).
- **Sending:** set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` and `EMAIL_FROM` in `.env` (any SMTP provider works, for example Brevo). With `SMTP_HOST` empty in development, the email is printed in the terminal so you can copy the link. In production the server refuses to start without SMTP settings. Use a sender address on a domain you have verified with your provider, or the mail may land in spam.
- **Existing accounts:** if you already have student accounts from before this update, mark them verified once: `db.users.updateMany({ emailVerified: { $exists: false } }, { $set: { emailVerified: true } })`.

## Course content
The web development course is defined in `src/seed-data/curriculum.json`: 3 levels (modules), 27 classes (lessons) and a test after each level (`quizzes.json`). Each class has `section` (the week), `objectives`, `notes` (simple markdown), `watch` (recommended videos), an `exercise` with a task checklist, and an optional `videoUrl` for your own recording.
- **Updating an existing database:** run `npm run seed -- --reset`. This overwrites the starter course and tests, and removes tests for old modules so they cannot block certificates. Students' old lesson progress is ignored because the class ids changed.
- **The slug stays `full-stack-web-development`** even though the course is now titled "Web Development: Beginner to Professional", so existing links, enrolments and payments keep working.
- **Editing content:** change `curriculum.json` and re-seed, or `PUT /api/admin/courses/:id` with a `modules` array. There is no in-app notes editor yet.
- **Access:** `GET /courses/:slug` only returns notes, exercises and videos to enrolled students (and for classes marked `free`). Everyone else gets titles, weeks and objectives.
- **Exercises:** students tick tasks and can submit a link or note. You can see submissions under `GET /admin/submissions`.

## Quizzes, coupons and reviews
- **Quizzes:** one per course module, with a pass mark (default 70%). Grading happens on the server. The answer key is only revealed after a student passes, so a failed attempt cannot be used to read the answers. Students can retake quizzes as often as they like. `/me/records` returns which quizzes are required and passed, and the frontend only unlocks the certificate when every lesson is done and every quiz is passed.
- **Coupons:** percentage or fixed amount, with an optional usage limit, expiry date and course. One use per student. The price is always recalculated on the server, so the amount sent to Paystack cannot be tampered with. A 100% coupon enrols the student directly without opening Paystack. Usage is counted when payment succeeds, so abandoned checkouts do not use up a coupon (a coupon with a tight limit can be slightly oversubscribed if several students pay at the same moment).
- **Reviews:** only enrolled students can post, one per student per course (posting again edits it). Names appear as "Tolu A." The course rating and review count update automatically. Admins can reply publicly or remove a review.

## Paystack
1. Put your **test** secret key in `.env` (`sk_test_...`). Switch to the live key only when you go live.
2. Dashboard > Settings > API Keys & Webhooks > set the **Webhook URL** to `https://YOUR-API-DOMAIN/api/payments/webhook`. For local testing, expose port 5000 with ngrok or a similar tunnel.
3. Flow: the frontend calls `POST /payments/initialize`, the student pays on Paystack, Paystack redirects to `FRONTEND_URL/payment/verify?reference=...`, and the page calls `GET /payments/verify/:reference`. The webhook confirms the same payment independently, so a student who closes the tab after paying is still enrolled. Both paths use one idempotent function, so double delivery is harmless.
4. The server checks the amount and currency against the course price before enrolling.

## Endpoints
| Method | Path | Auth | Notes |
|---|---|---|---|
| POST | `/auth/register`, `/auth/login` | - | `{ token, user }` |
| GET | `/auth/me` | student | Current user (includes `emailVerified`) |
| POST | `/auth/verify-email` | - | `{ token }` from the emailed link (valid 24 hours, single use) |
| POST | `/auth/resend-verification` | student | New link; one per minute |
| POST | `/auth/forgot-password` | - | `{ email }`. Always answers the same way, so it does not reveal which emails have accounts |
| POST | `/auth/reset-password` | - | `{ token, password }` (link valid 1 hour, single use) |
| GET | `/config` | - | Which sign-up steps are on: `{ approvalRequired, emailVerificationRequired, emailEnabled }` |
| GET | `/me/payment-info` | student | Bank details, the course price, and whether the student already said they paid |
| POST | `/me/payment-claim` | pending student | `{ note }` "I have paid" message for the admin |
| GET | `/admin/approvals?status=pending\|rejected` | admin | Students waiting for approval (those who said they paid come first) |
| POST | `/admin/approvals/:id/approve` | admin | `{ amount?, note? }` records the payment, enrols the student, opens their portal |
| POST | `/admin/approvals/:id/reject` | admin | `{ reason }` shown to the student |
| GET | `/courses`, `/courses/:slug` | optional | Paid content (`videoUrl`, `bonusUrl`) is only returned to enrolled students; free preview lessons always show their video |
| GET | `/me/records` | student | `{ enrolled, completed, payments }` |
| POST | `/progress` | student | `{ lessonId }` toggles completion (enrolled students only) |
| POST | `/payments/initialize` | student | `{ courseId }` (accepts `c1`, slug or `_id`) |
| GET | `/payments/verify/:reference` | student | Verifies with Paystack and enrols |
| POST | `/payments/webhook` | Paystack signature | `charge.success` |
| GET | `/admin/stats`, `/admin/students`, `/admin/payments` | admin | Same fields as the frontend sample data |
| POST | `/admin/payments/:id/refund` | admin | Refunds via Paystack and removes the enrolment |
| GET/POST | `/admin/courses` | admin | List / create |
| PUT | `/progress/exercise` | student | `{ lessonId, checked: [taskIndex], submission? }` saves exercise ticks and the link or note handed in |
| GET | `/admin/submissions` | admin | What students submitted with their exercises |
| GET | `/quizzes?course=slug` | student | Module quizzes with the student's best score (enrolled students only) |
| GET | `/quizzes/:id` | student | Questions without answers |
| POST | `/quizzes/:id/attempts` | student | `{ answers: [optionIndex, ...] }`, graded on the server |
| POST | `/coupons/validate` | student | `{ code, courseId }` returns the discounted price |
| GET/POST/DELETE | `/courses/:slug/reviews` | public / enrolled | Read reviews; post or edit your review (one per student); delete your review |
| GET/POST/PUT/DELETE | `/admin/quizzes` | admin | Create and manage quizzes (one per module) |
| GET/POST/PUT/DELETE | `/admin/coupons` | admin | Percentage or fixed coupons with optional limit, expiry and course |
| GET, POST `/:id/reply`, DELETE | `/admin/reviews` | admin | Moderate and reply to reviews |
| PUT/DELETE | `/admin/courses/:id` | admin | Edit (including `modules`, lesson `videoUrl`, `bonusUrl`, `published`) / delete (blocked once students are enrolled) |

Errors always look like `{ "message": "..." }`, which is what the frontend displays.

## Notes
- Lesson ids (`l1`, `l2`...) must be unique across all courses because progress is stored per lesson id. The admin API enforces this.
- Seeded `rating`, `reviews` and `students` are 0. Real ratings come with the Phase 2 reviews feature.
- Bonus courses are unlocked for anyone enrolled in a main course.
- Before going live: set `NODE_ENV=production`, use a long `JWT_SECRET`, serve over HTTPS, and set `FRONTEND_URL` to your real domain.
- Certificates are still rendered in the student portal. Server-issued certificates with a public verification page are a good next step, along with installments.
