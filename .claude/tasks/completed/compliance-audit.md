# Compliance audit (read-only, 10 December 2026)

Not legal advice. This is a code and local-app review against the owner's 20-item checklist. Nothing was changed.

## Results
| # | Item | Result | What was found |
|---|---|---|---|
| 1 | Privacy policy | MISSING | No page, no link. |
| 2 | Terms of service | MISSING | No page, no link. |
| 3 | Refund and cancellation policy | MISSING (high) | Guests pay without seeing the refund rules. They appear only in the cancellation email (`lib/email/templates.ts`, `policyText`). |
| 4 | Cookie policy | MISSING | See the inventory below. |
| 5 | Business identity, contact, copyright | MISSING (high) | No footer anywhere, no contact address. Confirmation email says "just reply to this email" but no reply-to is set (`lib/email/resend.ts`), so replies go to the sender address. |
| 6 | Cookie consent banner | OK today | Only sign-in/app cookies; no analytics or advertising. A banner becomes necessary if tracking is added. |
| 7 | Form consent | GAP | Booking form and sign-up show no privacy note or acceptance of terms. No marketing exists, so no marketing checkbox is needed. |
| 8 | Age / minors | GAP | No 18+ confirmation on bookings or accounts. |
| 9 | Unsubscribe | Not applicable | Only booking-related emails. |
| 10 | Export and deletion | GAP (high) | No way to request either. The audit log keeps tenant contact details permanently and cannot be edited. Guest anonymization runs only when the maintenance job is called, which is not scheduled. Booking custom fields are not anonymized. Deleting a Clerk user does not remove their row. |
| 11 | Data minimization | Mostly OK | No ID numbers or birth dates. Custom fields let an owner collect anything, including sensitive data, with no warning (except a guest-data note on bookings). Guest IP is stored as an unsalted hash for rate limiting. |
| 12 | Third parties | OK | Clerk (sign-in), Supabase (data, photos), Stripe (payments), Resend (email). No analytics or ad scripts. Clerk telemetry runs on development keys. |
| 13 | Dark patterns | OK (code review) | None found. |
| 14 | Pricing transparency | Mostly OK | Rate, cleaning fee, tax and total shown before payment; no recurring charges. Missing: refund rules (item 3). |
| 15 | Testimonials | OK | None. |
| 16 | Claims and licences | Minor | Landing page says "payouts" (`app/page.tsx`); the app records payments but sends no payouts. Fonts (Geist, OFL) and icons (Lucide, ISC) are free to use. Terms should require owners to have rights to their photos. |
| 17 | Alt text | OK | Images have descriptions or sensible fallbacks. |
| 18 | Colour contrast | Mostly OK | Text 5:1 to 17:1 (passes). Input borders are 1.4:1; guidance for control outlines is 3:1. |
| 19 | Keyboard | OK (code review) | Skip link, focus rings, dialog components; the one clickable table row also has a button. Not tested by hand across every screen. |
| 20 | Access rules and keys | Mostly OK | Database tests 00-12 passed; signed-out requests to private pages are refused; no secret keys found in tracked files. Gaps: no security headers (framing, content type, referrer, HTTPS); custom roles do not restrict receipt/photo storage; `npm audit` reports 2 advisories in Next's bundled PostCSS (1 high), fixed only by a major Next upgrade, build-time so low practical risk. No professional security audit. |

## Cookies and browser storage
| Name | Set by | Purpose | Type |
|---|---|---|---|
| `__client_uat*`, `__session*`, `__clerk_db_jwt*` | Clerk | Sign-in session (`__clerk_db_jwt` is development only) | Necessary |
| active-account cookie | App | Remembers which portfolio is selected | Necessary |
| `profile_synced` (24h) | App | Limits how often the profile is refreshed | Functional |
| localStorage `__clerk_environment`, `__clerk_protect_*`, `clerk_telemetry_throttler` | Clerk | Sign-in settings, bot protection, development telemetry | Necessary / development |
Stripe sets its own cookies on its payment page.

## Outside the checklist, for a lawyer or accountant
Occupancy/sales tax registration and remittance, short-term rental permits, Fair Housing wording in listings, and, if other owners use the platform, your role in their guests' and tenants' data.

## Proposed fixes (not started)
- A. Footer, privacy, terms, refund and cookie pages; refund rules and policy links beside the pay button. Needs: business name, contact email, mailing address, state.
- B. 18+ and terms checkbox at booking; reply-to address; "payouts" wording; input border contrast; security headers.
- C. Data export/deletion request process; removing tenant details from the audit log on deletion; scheduled cleanup (needs deployment).
