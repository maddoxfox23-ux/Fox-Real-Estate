# Phase 5 — Direct Booking (public stays, Stripe checkout, guest emails)

## Goal
Guests can browse published short-term rentals without signing in, book with name + email, and pay in full through Stripe. The booking confirms only when Stripe's webhook says payment succeeded. Owners control what is public, send automatic emails to guests, and set cancellation rules that are used to work out refunds.

## Decisions (from owner)
- Payment: Stripe Checkout, full amount up front, **test mode first**. Booking confirmed **only by the webhook**. The success redirect is display-only.
- Email: Resend. Four sequences: confirmation, pre-arrival reminder, check-in instructions, post-stay thank-you. Each can be turned on or off per property, and the owner can edit the text.
- Cancellation: per-property rules (full refund until N days before check-in, then partial %, then none). Refund amounts are calculated automatically.
- Visibility: opt-in "Publish" switch, short-term rentals only. Nothing is public by default.
- Guests: no account. Name + email (phone optional). The signed-out landing page links to "Browse stays". Staff sign-in stays available but is not forced.

## Recommended split (each sub-phase ships on its own)
- **5a Public browse + publish** (~M): listing fields, photos, publish switch, /stays pages, availability calendar, manage-listing UI, landing link. No payments yet. "Request to book" is hidden.
- **5b Stripe checkout** (~L): holds, checkout session, webhook, confirmation page, payment records, owner sees direct bookings.
- **5c Emails + cancellation** (~M/L): templates, send log, cron sender, cancellation policy, staff-initiated cancel with automatic refund.
Each sub-phase runs the full loop: database-dev -> backend-dev + frontend-dev -> step-checker.

## Scope (out — later)
Guest self-service cancel or modify (staff cancel only in 5c), guest accounts, reviews, coupons, dynamic or seasonal pricing, lodging and sales tax calculation, deposits or split payments, channel sync (Airbnb/VRBO iCal), multi-currency, SMS, rich-HTML email editor, search by map.

## Data model (new idempotent migration per sub-phase; never edit applied migrations; hand-update `src/types/supabase.ts`)
- **listings** (1:1 with property, account_id + composite FK to properties): slug (unique, URL-safe), title, description, nightly_rate_cents, cleaning_fee_cents, other fee fields (name + cents, max 3), max_guests, min_nights, check_in_time, check_out_time, timezone, house_rules, is_published (default false). Publishing is allowed only if the property type is short-term and the required fields are filled in (CHECK constraint or trigger).
- **listing_photos**: listing_id, account_id, storage_path, sort_order, alt_text. Storage bucket `listing-photos` (private, 5 MB, jpg/png/webp). Owners write through account-member policies. Anonymous visitors can read only objects whose listing is published (a policy that calls a security-definer helper).
- **bookings (alter)**: guest_email, guest_phone, guest_count, source ('manual' | 'direct'), status adds 'pending_payment' + 'expired', hold_expires_at, public_token (random uuid; used for the confirmation page link), stripe_checkout_session_id (unique). Pending holds must count in the existing btree_gist overlap constraint. Expired and cancelled bookings must not count.
- **booking_payments (alter)**: stripe_payment_intent_id, stripe_refund_id (unique where not null), kind includes 'refund'.
- **stripe_events**: event_id (PK), type, received_at, processed_at. This is the idempotency ledger.
- **cancellation_policies** (per listing): full_refund_days, partial_refund_days, partial_refund_pct (0–100). An SQL function `refund_amount_cents(booking_id, cancel_at)` makes the calculation testable.
- **email_templates** (per listing × kind): kind enum (confirmation, pre_arrival, check_in, post_stay), enabled, subject, body_text with whitelisted `{{placeholders}}`, offset_days. Defaults are seeded when a listing is created.
- **email_sends**: booking_id, kind, status (queued/sent/failed), resend_id, attempts, sent_at, **UNIQUE(booking_id, kind)**. This is the no-duplicates guarantee.
- **rate_limits**: key (hashed IP or email), window_start, count. Used by the hold RPC.

## Public reads without weakening RLS
- Base tables get **no anon policies**. Public data comes out only through `SECURITY DEFINER` functions (`set search_path = ''`, `REVOKE ALL FROM public`, `GRANT EXECUTE TO anon, authenticated`):
  `public_list_stays()`, `public_get_stay(slug)`, and `public_stay_unavailable_dates(slug, from, to)`. These return only published listing fields, photo paths, and blocked date ranges. They never return guest names, emails, amounts paid, or account ids.
- Pages call these functions with the **anon key on the server**. No service-role key is used for reads.
- **Where the service role is unavoidable:** creating a hold, the Stripe webhook, and the email cron all run with no signed-in user. Granting these writes to `anon` would let anyone holding the public anon key call them directly and skip our rate limits. So: a single `lib/supabase/admin.ts` (`import "server-only"`) may be imported only by `app/api/checkout/route.ts`, `app/api/stripe/webhook/route.ts`, and `app/api/cron/*`. Even there, the admin client calls only narrow RPCs granted solely to `service_role` (`create_booking_hold`, `confirm_booking_from_stripe`, `record_stripe_refund`, `claim_due_emails`), never broad table writes. **This changes Phase 4's "no service-role key anywhere" rule, so the owner must sign off.**

## Double-booking and checkout races
1. The checkout route checks the input with Zod and recalculates the price **from the database** (it never trusts the price from the browser). It then calls `create_booking_hold`. That function first marks overlapping expired holds as 'expired', checks the rate limit, and then inserts a `pending_payment` booking with `hold_expires_at = now() + 30 min`. The overlap constraint stops two guests from holding the same dates. The second guest sees "Those dates were just taken."
2. A Stripe Checkout Session is created with `expires_at` = the hold expiry (30 min is Stripe's minimum), `metadata.booking_id`, and an idempotency key equal to the booking id.
3. On `checkout.session.completed`, the webhook verifies the signature and inserts the event into `stripe_events`. If the event is a duplicate, it returns 200 and does nothing. Otherwise it confirms the booking and records the payment in one transaction. If the hold already expired and the dates were taken in the meantime, the guest gets a full automatic refund and an apology email, and the owner is flagged.
4. On `checkout.session.expired`, the hold is released. The cron also sweeps expired holds as a fallback.

## Pages (frontend-dev)
- `/` signed-out: add a "Browse stays" link. Staff sign-in is unchanged.
- `/stays`: grid of published listings (photo, title, from-price, max guests).
- `/stays/[slug]`: gallery, description, rules, times, availability calendar, date and guest picker, price breakdown, "Book" button.
- `/stays/[slug]/checkout`: name, email, phone (optional), a honeypot field, a summary, and a shown cancellation policy. The page posts to the checkout route and redirects to Stripe.
- `/stays/booking/[token]`: confirmation page. It reads the status from the database and shows "Processing…" until the webhook confirms the booking.
- Staff: a "Listing" tab on short-term properties (fields, photo upload/reorder/delete, Publish switch with a list of missing fields, cancellation policy, email templates with preview and test send). The bookings list gets a "Direct" badge and a "Cancel & refund" button that shows the calculated refund before confirming.
- `/stays/*` pages are server-rendered with `noindex` until the owner decides on SEO.

## API (backend-dev)
- `POST /api/checkout`: public. Steps: Zod check → hold → Stripe session → `{ url }`.
- `POST /api/stripe/webhook`: public. Reads the raw body, runs `stripe.webhooks.constructEvent`, then handles `checkout.session.completed`, `checkout.session.expired`, and `charge.refunded`.
- `GET /api/cron/emails` (5c) and `GET /api/cron/expire-holds` (5b): require `Authorization: Bearer ${CRON_SECRET}`. Hourly. The email route claims due rows (`UNIQUE(booking_id, kind)` + status) and then sends with a Resend `Idempotency-Key` equal to email_send id. Send times use the listing's timezone.
- Server actions (Clerk + RLS, user client): listing CRUD, photo upload, publish toggle, policy and templates, cancel booking (calls the Stripe refund API through `lib/stripe/`, and the refund amount comes from the SQL function).
- Middleware: make `/stays(.*)`, `/api/checkout`, `/api/stripe/webhook`, and `/api/cron(.*)` public routes. Update api-contract.md.

## Security and privacy risks
- **Guest PII**: stored only in RLS tables. Public functions never return it. It is not logged. Emails go only to the booking's own address. Retention period is an open question.
- **Webhook**: signature verified on the raw body. Events are idempotent. Amounts are cross-checked against the booking before confirming.
- **Abuse and spam**: honeypot field, Postgres rate limits (holds per IP and per email per hour, active holds per email), Zod length limits. A CAPTCHA (Turnstile) would be a new service, so it is listed as an open question.
- **Email injection**: templates are plain text, and placeholders are HTML-escaped into a fixed layout. Header fields cannot contain line breaks.
- **Secrets**: Stripe, Resend, service-role, and cron keys are server-only. Step-checker greps that `"use client"` files never import `lib/stripe`, `lib/supabase/admin`, or `actions/`.
- **Enumeration**: slugs are public on purpose. Booking tokens are random uuids, and the confirmation page shows a minimal summary.

## Tests
- **pgTAP**: anon cannot select any base table (listings, photos, bookings, email_*, stripe_events). Public functions return only published listings and never expose PII columns. An unpublished or long-term property is invisible. Storage anon read works only for published listings. A second overlapping hold fails. Expired holds are released. `refund_amount_cents` is correct at policy boundaries. `UNIQUE(booking_id, kind)` holds. Service-role-only functions cannot be called by anon or authenticated. Cross-account isolation is tested for every new table.
- **Manual (test mode)**: Stripe test card 4242 confirms. Test card 4000…0002 declines and no booking is created. Replaying a webhook makes no duplicate. Two browsers on the same dates: one wins. Letting a hold expire frees the dates. Cancelling at each policy tier refunds the right amount. Running cron twice sends no duplicate emails.
- Lead runs `npx tsc --noEmit`, `npm run lint`, and `npm run build`. Step-checker does the standard checks plus a secret-boundary grep and a review of the public function column lists.

## Owner setup (manual)
1. **Stripe**: create an account and stay in test mode. Add `STRIPE_SECRET_KEY` and `NEXT_PUBLIC_SITE_URL` to `.env.local`. For local testing, install the Stripe CLI (we'll ask first) and run `stripe listen --forward-to localhost:3000/api/stripe/webhook`, which prints `STRIPE_WEBHOOK_SECRET`. No deploy is needed. On a live deploy, add a webhook endpoint in the Stripe dashboard.
2. **Supabase**: add `SUPABASE_SERVICE_ROLE_KEY` (server-only) to `.env.local`.
3. **Resend** (5c): create an account and verify a sending domain you own (DNS records at your registrar). Add `RESEND_API_KEY` and `EMAIL_FROM`.
4. **Cron** (5c): Vercel Cron needs a deployed app (Vercel project + env vars + `CRON_SECRET`). Locally, we trigger the route by hand.
Claude never reads or writes `.env*`. The owner pastes the keys in.

## Decided defaults (owner: "make good choices, I must be able to change them later")
Rule for all of these: store each as a setting (per-account `booking_settings` row, or per-property where noted), editable in the owner UI. Never hard-code. Changing a setting affects future bookings/sends only.

| Topic | Default | Where it lives |
|---|---|---|
| Hold length | 30 min (Stripe minimum for checkout expiry; range 30-120) | account setting `hold_minutes` |
| Owner notification | Email owner on every new confirmed booking | account setting `notify_owner_on_booking` (on/off) |
| Taxes and fees | Price = nightly rate x nights + cleaning fee. Add an optional per-property `tax_percent` (default 0) and a displayed line "Taxes". No tax logic beyond a flat percent; owner is responsible for local tax rules | per-property fields |
| Spam protection | Honeypot field + Postgres rate limits (no CAPTCHA, no new service). Turnstile can be added later behind the same form | code; rate-limit numbers as constants in one file |
| Guest data retention | Keep 2 years after check-out, then anonymize name/email/phone (keep amounts and dates for reports). A scheduled cleanup route does this; until deployed, manual | account setting `guest_data_retention_months` (default 24) |
| Email timing | Pre-arrival 7 days before check-in; check-in instructions 1 day before at 10:00 property-local time; thank-you 1 day after check-out | per-property offsets and send hour |
| Domain | None assumed. Use Resend's shared test sender (onboarding address) in development; add a verified domain before real guests. Stripe test mode until then | env `EMAIL_FROM` |
| Search engines | Not indexed: `noindex` on /stays pages and no sitemap entry until the owner flips the switch | account setting `stays_indexable` (default off) |

## Still needs owner approval before 5b starts
1. Confined service-role use (see "Public reads"): one server-only file, used only by checkout, webhook and cron routes, calling four narrow functions. 5a does not need it.
