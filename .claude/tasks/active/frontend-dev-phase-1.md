# frontend-dev — phase-1

## Goal
Build the Phase 1 UI: Clerk provider and sign-in/up pages, app shell with nav, dashboard (portfolio totals, count by type, property cards, empty and loading states), add/edit property forms with inline Zod errors, account members/invites page and invite-accept page.

## Environment constraints (override your agent defaults)
- Next.js 15 App Router already scaffolded; root layout at `app/layout.tsx`; no `src/app`. Path alias `@/*` -> project root.
- shadcn/ui (base-ui style) components already exist in `components/ui`: button, card, input, label, select, textarea, badge, skeleton, dialog, dropdown-menu, sonner, table. `cn` is in `lib/utils.ts`. Do NOT run `shadcn init` or `shadcn add`. Read each component before using it (base-ui APIs differ from Radix: e.g. no `asChild`; check the `render` prop / exported parts).
- There is NO shadcn `form` component. Use `react-hook-form` (v7) + `@hookform/resolvers/zod` (v7) + Zod v4 directly with the existing Input/Label/Select/Textarea, rendering field errors inline under each field.
- Clerk `@clerk/nextjs` v7: `ClerkProvider`, `SignIn`, `SignUp`, `UserButton`, and the signed-in/out control components — check `node_modules/@clerk/nextjs` exports for the exact v7 names before using.
- Project rule: a `"use client"` file must NEVER import from `@/actions/*` or `@/lib/supabase/*`. Call server actions from Server Components, or pass them into client components as props (e.g. `<PropertyForm action={createProperty} />`, `<DeletePropertyButton action={deleteProperty} id={...} />`). Client files MAY import from `@/lib/validations/*` (client-safe) and `@/src/types/supabase` (types only).
- No `any`. No new libraries. Never read/write `.env*`. No git commits.

## Inputs
- C:\Users\maddo\Desktop\Claude Real Rstate\CLAUDE.md
- C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\phase-1.md
- C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\completed\api-contract.md (authoritative action signatures and routes)
- C:\Users\maddo\Desktop\Claude Real Rstate\actions\ , C:\Users\maddo\Desktop\Claude Real Rstate\lib\validations\ (read-only)
- C:\Users\maddo\Desktop\Claude Real Rstate\src\types\supabase.ts (read-only)
- C:\Users\maddo\Desktop\Claude Real Rstate\components\ui\ (read-only, existing primitives)
- C:\Users\maddo\Desktop\Claude Real Rstate\app\layout.tsx, app\page.tsx, app\globals.css

## Outputs
1. `app/layout.tsx`: wrap in `ClerkProvider`; add sonner `Toaster`; metadata title "Portfolio" / description for a real estate portfolio manager. (Explicitly assigned to you for this phase.)
2. `app/page.tsx`: replace scaffold with a simple landing: if signed in `redirect("/dashboard")`, else headline + Sign in / Sign up buttons.
3. `app/(public)/sign-in/[[...sign-in]]/page.tsx` and `app/(public)/sign-up/[[...sign-up]]/page.tsx` with centered Clerk components.
4. `app/(pages)/layout.tsx`: app shell with top nav (brand, links Dashboard / Account, `UserButton`).
5. `app/(pages)/dashboard/page.tsx` (Server Component): calls `ensureAccount()` then `getPortfolioSummary()` and `listProperties()`; renders summary cards (total current value formatted USD, total purchase price, property count, count by type), a responsive grid of property cards (name, city/state, type badge, status badge, current value, Edit link), an empty state with an "Add your first property" CTA when there are no properties, and an "Add property" button. Show a friendly error card if an action returns `ok: false`.
6. `app/(pages)/dashboard/loading.tsx`: skeletons for summary cards and property grid.
7. `app/(pages)/properties/new/page.tsx` and `app/(pages)/properties/[id]/edit/page.tsx` (Next 15: `params` is a Promise — `await params`); edit page loads via `getProperty` and calls `notFound()` if missing; edit page includes a Delete button with a confirm dialog.
8. `components/properties/property-form.tsx` (`"use client"`): react-hook-form + `zodResolver(propertyFormSchema)`; all fields from the schema; inline errors; maps server `fieldErrors` back onto fields via `setError`; toast on success and `router.push("/dashboard")`; receives the submit server action as a prop.
9. `components/properties/property-card.tsx`, `components/properties/delete-property-button.tsx`, `components/dashboard/portfolio-summary.tsx`, `components/dashboard/empty-state.tsx`, `components/nav/app-nav.tsx`, plus any account/invite components under `components/account/`.
10. `app/(pages)/account/page.tsx`: account name, members list, and (owner only) invite form (email + role) showing the generated link `/invite/<token>` with a copy button, pending invites list with Revoke. Members see a read-only view.
11. `app/(pages)/invite/[token]/page.tsx`: "Join this portfolio" confirm button that calls `acceptInvite` (passed as prop) then redirects to `/dashboard`; shows an error if invalid.
12. Formatters (e.g. `formatUSD`) go in `lib/format.ts`. Do NOT create a `lib/utils/` directory (it would clash with the existing `lib/utils.ts`).

## File Scope (write only here)
- `app/layout.tsx`, `app/page.tsx`, `app/globals.css` (only if needed)
- `app/(public)/`, `app/(pages)/`
- `components/` (do not modify existing files in `components/ui/` unless a primitive is broken; report it if so)
- `lib/hooks/`, `lib/stores/`, `lib/format.ts`
- `.claude/tasks/completed/frontend-dev-phase-1.json`

Do NOT touch `actions/`, `lib/validations/`, `lib/supabase/`, `middleware.ts`, `supabase/`, `src/types/`. If the contract is wrong or missing something, report it in `notes` instead of editing backend files.

## Verification
- `npx tsc --noEmit` passes from the project root.
- `npm run lint` passes.
- `npm run build` is attempted; a failure caused only by missing env vars at build time is acceptable and must be reported verbatim in notes; any other failure must be fixed.
- Grep self-check: no `"use client"` file imports from `@/actions` or `@/lib/supabase`; no `any`.

## Completion report
Write `C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\completed\frontend-dev-phase-1.json`:
```json
{ "agent": "frontend-dev", "phase": "phase-1", "status": "DONE" | "BLOCKED",
  "artifacts": ["<every file path written>"],
  "verification": { "tsc": "pass|fail", "lint": "pass|fail", "build": "pass|fail|env-only-fail" },
  "notes": ["..."] }
```
