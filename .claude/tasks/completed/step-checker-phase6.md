# Phase 6B-1 + 6B-2 gate (step-checker)

Verdict: PASS WITH FIXES. Static review only. Nothing was run: the migrations, pgTAP 08/09, tsc, lint and build have not been executed by anyone yet.

## What passed
1. Every admin action checks admin access before touching data, and every write also asks for a recent password check. Pages check access too, not only the layout.
2. No role or permission is ever taken from the browser. The active-account cookie is only a hint and is re-checked against the database.
3. The service-role client is used only for checkout, webhook, cron, email dispatch, cancellation refunds and job-run recording. Never for roles, members or flags.
4. No `any`, no raw SQL outside migrations, admin client files import no server code, and the health page returns yes/no for keys, only for the platform admin.
5. Roles migration: members cannot change their own role, cannot grant more than they hold, cannot touch the Owner role or remove the last Owner (except for a tiny race, M1). No function can add a platform admin. The audit log is append-only and readable only by account admins. All new functions set `search_path=''` and have their execute rights revoked from public/anon. Every new table has RLS.
6. Audit snapshots drop guest name/email/phone/notes, booking payment notes and check-in instructions.
7. Default Owner and Member roles can do everything they could before. Cron and webhook responses are unchanged apart from the extra recording call.

## Must fix before sign-off
- **H1 (HIGH, database-dev):** the permission guard on `role_permissions` can be bypassed by an UPDATE that changes `entity` or `role_id`. A non-owner who holds Admin update could create a role with Admin rights (or steal the Owner row) and give it to a second person. Fix: in `private.role_permissions_guard`, raise AR004 when an UPDATE changes `role_id`, `entity` or `account_id`; add pgTAP tests. Not reachable with default roles, only after an Owner hands out Admin update.

## Should fix
- **M3 (backend-dev + frontend-dev):** the password re-check was never tested with Clerk. If Clerk does not recognise it, every admin write fails with a message that offers no way forward. Test it first thing in the browser.
- **M2 (database-dev, owner decision):** custom roles restrict database rows only. File uploads (receipts, photos) and the report totals functions are not role-aware.
- **M1 (database-dev):** lock the account row in the last-owner check so two owners cannot demote each other at the same moment.
- **L6:** every signed-in page now makes two extra permission calls, and the settings page loads account settings twice. Re-measure /dashboard speed against phase6a-done.
- **L3:** expenses CSV route should refuse when the account cannot be found.

## Small items
Dashboard card for roles without Reports read (L4), webhook retry shown as "Failed" (L5), audit filter and label names do not match real table names (L7), 404 for any role load error and non-resetting member table state (L8), one missing revoke on `private.is_counts_object` (L1), Owner role description editable by a non-owner admin (L2). Pre-existing: `components/stays/booking-form.tsx` imports an action in a client file.

## Could not verify
pgTAP and build results, Clerk re-verification behavior, live RLS behavior of H1, cron/webhook parity against the previous code (no git in the shell), and anything in `.env*` (not read).

## Browser checks for the owner
See `manual_browser_checks` in `step-checker-phase6.json`. Priority order: apply migrations and run `supabase test db`; non-admin cannot reach /admin; password re-check prompt works on a role change; read-only mode on a view-only user; audit shows no guest details; health shows only Set/Missing; reports CSV downloads as Member; core app regression as Member and Owner; account rename/switch freshness.
