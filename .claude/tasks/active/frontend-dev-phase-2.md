# frontend-dev — phase-2

## Goal
Build the Phase 2 screens (tenants, leases, lease detail with payments, dashboard rent summary, property-card occupancy, nav links) against the shared interface.

## Inputs (read first)
- C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\active\phase-2-interface.md  (AUTHORITATIVE: routes, action names/signatures, types, schema field names, error strings)
- C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\phase-2.md
- C:\Users\maddo\Desktop\Claude Real Rstate\CLAUDE.md
- C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\completed\api-contract.md (Phase 1 conventions)
- C:\Users\maddo\Desktop\Claude Real Rstate\src\types\supabase.ts
- Existing UI patterns: components/properties/property-form.tsx (RHF + zodResolver + base-ui Select via Controller + `items` prop + server-action-as-prop), components/properties/property-card.tsx, components/properties/delete-property-button.tsx, components/dashboard/portfolio-summary.tsx, components/nav/app-nav.tsx, app/(pages)/dashboard/page.tsx, app/(pages)/properties/[id]/edit/page.tsx, lib/format.ts, components/ui/*

NOTE: backend-dev is writing `actions/tenants.ts`, `actions/leases.ts`, `actions/payments.ts` and `lib/validations/{tenant,lease,payment}.ts` IN PARALLEL. They may not exist yet when you start. Import them exactly as named in the interface file; do not create or edit them.

## Outputs
Pages (server components; fetch via actions, pass server actions to client forms as props like property-form does):
- `app/(pages)/tenants/page.tsx`, `app/(pages)/tenants/new/page.tsx`, `app/(pages)/tenants/[id]/edit/page.tsx`
- `app/(pages)/leases/page.tsx`, `app/(pages)/leases/new/page.tsx` (reads `searchParams.propertyId` — Next 15: `searchParams` is a Promise), `app/(pages)/leases/[id]/page.tsx`, `app/(pages)/leases/[id]/edit/page.tsx` (Next 15: `params` is a Promise)
- EDIT `app/(pages)/dashboard/page.tsx`: also fetch `getRentSummary()` and `getPropertyOccupancy()`; render rent summary; pass occupancy to PropertyCard.
Components (suggested; names flexible within components/):
- `components/tenants/tenant-form.tsx`, `components/tenants/delete-tenant-button.tsx`
- `components/leases/lease-form.tsx` (property + tenant base-ui Selects, dates via `<Input type="date">`, money inputs inputMode="decimal"), `components/leases/lease-status-badge.tsx`, `components/leases/lease-balance.tsx`, `components/leases/delete-lease-button.tsx` (owners only)
- `components/payments/payment-form.tsx` (create + edit modes; `period_month` via `<Input type="month">`; default paid_on/period_month passed in as props from the server page — the page gets today's date from... do NOT compute dates in server components; instead default from `balance.periodMonth` and leave paid_on empty OR compute in the client form inside an event/effect — avoid impure render calls), `components/payments/payment-history.tsx`, `components/payments/delete-payment-button.tsx` (rendered only when role === "owner")
- `components/dashboard/rent-summary.tsx`
- EDIT `components/properties/property-card.tsx`: optional prop `occupancy?: { tenantName: string; leaseId: string } | null`; for `long_term_rental` show "Tenant: <name>" (link to `/leases/<leaseId>`) or "Vacant" (with "Add lease" link to `/leases/new?propertyId=<id>`).
- EDIT `components/nav/app-nav.tsx`: add "Tenants" (/tenants) and "Leases" (/leases) links.
- EDIT `lib/format.ts`: add `formatCents(cents: number): string` (USD, 2 decimals) and `formatDate(date: string): string` for "YYYY-MM-DD" (parse parts manually; do not use `new Date("YYYY-MM-DD")` which shifts by time zone) and `formatMonth("YYYY-MM-01")` -> "December 2026".
- Converting cents back to dollars for edit-form defaults: `(cents / 100).toFixed(2)`.
- If a needed shadcn base-ui primitive is missing (e.g. table, badge, dialog), add it by hand under components/ui/ following the existing files' style. DO NOT run `shadcn init` or `shadcn add`. Prefer plain semantic `<table>` with Tailwind if simpler.

Requirements:
- Accessible forms: labels tied to inputs, `aria-invalid`, `aria-describedby` error ids, `role="alert"` for errors (copy property-form pattern). Map server `fieldErrors` back to fields.
- Show action error strings verbatim (e.g. overlap message) and toasts via sonner as existing code does.
- Overdue badge text "Overdue"; amounts via formatCents; "Edited" marker on payments with `edited_at`.
- Lease form property list: from `listProperties()` filtered to `property_type === "long_term_rental"` and `status !== "sold"`; tenant list from `listTenants()`; if no tenants, show a link to `/tenants/new`.
- Owner-only controls use `getCurrentAccount()` role.
- Empty and error states on every list page (reuse ErrorCard-like pattern).
- No `any`; no imports of `@/lib/supabase/server` or `@/actions/*` inside "use client" files (receive actions as props). Type-only imports from `@/lib/validations/*` are fine.
- Lint pitfalls: no `Date.now()` / `new Date()` during server-component render; base-ui Select typing is strict — follow the property-form Controller pattern (`items`, `value ?? null`, `onValueChange`).

Completion JSON `C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\completed\frontend-dev-phase-2.json`:
`{ "agent": "frontend-dev", "phase": "phase-2", "status": "DONE"|"FAILED", "artifacts": [paths], "compiler_verified": false, "deviations": [], "notes": [] }`

## File Scope (may write ONLY these)
- app/(pages)/tenants/**, app/(pages)/leases/**, app/(pages)/dashboard/page.tsx
- components/tenants/**, components/leases/**, components/payments/**, components/dashboard/rent-summary.tsx, components/properties/property-card.tsx, components/nav/app-nav.tsx, components/ui/** (new primitives only)
- lib/format.ts
- .claude/tasks/completed/frontend-dev-phase-2.json
Do NOT touch actions/, lib/validations/, lib/supabase/, middleware.ts, supabase/, src/types/, any .env*. No new npm packages. If you lack a shell, say so; do not claim tsc/lint/build passed.

## Verification
- All listed routes exist as page.tsx files; nav contains /tenants and /leases.
- Every import from `@/actions/*` and `@/lib/validations/*` matches a name in phase-2-interface.md.
- No `"use client"` file imports `@/actions/` or `@/lib/supabase/server`.
- No `any`; no `Date.now()`/`new Date()` in server component render bodies.
- Completion JSON written.
