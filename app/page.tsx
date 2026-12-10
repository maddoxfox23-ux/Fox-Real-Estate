import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@clerk/nextjs/server";
import { BarChart3, Building2, CalendarDays, Globe, Receipt, Users } from "lucide-react";
import { planCharge } from "@/components/billing/plan-format";
import { PricingCards } from "@/components/billing/pricing-cards";
import { ProductPreview } from "@/components/landing/product-preview";
import { SiteFooter } from "@/components/legal/site-footer";
import { buttonVariants } from "@/components/ui/button";
import { PLANS } from "@/lib/validations/billing";

const FEATURES = [
  {
    icon: Building2,
    title: "Long-term rentals",
    body: "Keep properties, tenants and leases together. Record rent payments and see what is still outstanding.",
    plan: null,
  },
  {
    icon: CalendarDays,
    title: "Short-term bookings",
    body: "Follow vacation-rental stays on a calendar or list, with guest details and payments.",
    plan: null,
  },
  {
    icon: Receipt,
    title: "Expenses and receipts",
    body: "Log costs by property and category, attach the receipt, and see them on your dashboard.",
    plan: null,
  },
  {
    icon: BarChart3,
    title: "Profit reports",
    body: "Income and expenses for any period, across the portfolio or one property, with CSV export.",
    plan: "Pro",
  },
  {
    icon: Globe,
    title: "Listings and direct booking",
    body: "Publish a page with photos and rates where guests pick dates and pay by card. Pre-arrival, check-in and thank-you emails send automatically.",
    plan: "Pro",
  },
  {
    icon: Users,
    title: "Teams and control",
    body: "Share your portfolio with partners on Pro. Portfolio adds custom roles, an audit log, custom fields and form layouts.",
    plan: "Pro",
  },
];

const FAQ = [
  {
    question: "How does billing work?",
    answer: `Starter is free. Paid plans are charged in US dollars through Stripe, monthly or yearly: Pro is ${planCharge("pro", "month")} or ${planCharge("pro", "year")}, and Portfolio is ${planCharge("portfolio", "month")} or ${planCharge("portfolio", "year")}.`,
  },
  {
    question: "Is yearly billing paid up front?",
    answer: "Yes. A yearly plan is charged once for the whole year.",
  },
  {
    question: "Does my plan renew automatically?",
    answer: "Yes. Paid plans renew at the end of each month or year until you cancel.",
  },
  {
    question: "Can I cancel any time?",
    answer: "Yes, from the Billing page. You keep your plan until the end of the period you have paid for.",
  },
  {
    question: "What happens if I move to a lower plan?",
    answer: `Your data is never deleted. You cannot add more than the new plan allows (${PLANS.starter.name} covers ${PLANS.starter.limits.properties} properties and ${PLANS.starter.limits.users} user), and moving to Starter unpublishes your listings.`,
  },
  {
    question: "Where do online guest payments go?",
    answer: "Guest booking payments are currently processed through our Stripe account. They are not deposited directly into yours.",
  },
];

const NAV_LINK =
  "rounded-md px-2 py-1 text-sm text-slate-300 outline-none hover:text-white focus-visible:ring-2 focus-visible:ring-white";
const SOLID =
  "inline-flex h-11 items-center justify-center rounded-full bg-white px-6 text-sm font-semibold text-slate-950 outline-none transition-colors hover:bg-slate-200 focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950";
const GHOST =
  "inline-flex h-11 items-center justify-center rounded-full border border-white/30 px-6 text-sm font-semibold text-white outline-none transition-colors hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-white";

export default async function Home() {
  const { userId } = await auth();
  if (userId) redirect("/dashboard");

  return (
    <div className="min-h-screen bg-background">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-slate-950"
      >
        Skip to main content
      </a>

      <div className="relative overflow-hidden bg-slate-950 text-white">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_50%_at_20%_0%,rgba(59,100,220,0.45),transparent_70%),radial-gradient(45%_40%_at_90%_20%,rgba(255,190,115,0.22),transparent_70%)]"
        />
        <header className="relative mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-4 sm:px-6">
          <span className="text-lg font-semibold tracking-tight">Portfolio</span>
          <nav aria-label="Main" className="flex flex-wrap items-center gap-1 sm:gap-3">
            <a href="#features" className={NAV_LINK}>
              Features
            </a>
            <a href="#pricing" className={NAV_LINK}>
              Pricing
            </a>
            <Link href="/stays" className={NAV_LINK}>
              Browse stays
            </Link>
            <Link href="/sign-in" className={NAV_LINK}>
              Sign in
            </Link>
            <Link href="/sign-up" className={buttonVariants({ className: "bg-white text-slate-950 hover:bg-slate-200" })}>
              Start free
            </Link>
          </nav>
        </header>

        <section id="main-content" tabIndex={-1} className="relative mx-auto max-w-6xl px-4 pt-14 pb-20 text-center outline-none sm:px-6 sm:pt-20">
          <h1 className="mx-auto max-w-3xl text-4xl font-semibold tracking-tight text-balance sm:text-6xl">
            Every rental, one clear picture.
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-base text-pretty text-slate-300 sm:text-lg">
            Leases, vacation bookings, rent and expenses for the properties you manage, in one place.
            Paid plans let you share it with your partners.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Link href="/sign-up" className={SOLID}>
              Start free
            </Link>
            <a href="#pricing" className={GHOST}>
              See pricing
            </a>
          </div>
          <ProductPreview />
        </section>
      </div>

      <main>
        <section id="features" aria-labelledby="features-heading" className="mx-auto max-w-6xl scroll-mt-4 px-4 py-20 sm:px-6">
          <h2 id="features-heading" className="text-center text-3xl font-semibold tracking-tight">
            From the first lease to the year-end numbers
          </h2>
          <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(({ icon: Icon, title, body, plan }) => (
              <li key={title} className="rounded-2xl border bg-card p-6 shadow-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="grid size-10 place-items-center rounded-xl bg-primary/10 text-primary">
                    <Icon className="size-5" aria-hidden="true" />
                  </span>
                  {plan ? (
                    <span className="rounded-full border px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
                      {plan} and up
                    </span>
                  ) : null}
                </div>
                <h3 className="mt-4 font-semibold">{title}</h3>
                <p className="mt-1.5 text-sm text-muted-foreground">{body}</p>
              </li>
            ))}
          </ul>
        </section>

        <div id="pricing">
          <PricingCards
            heading={
              <>
                <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">Simple pricing</h2>
                <p className="mt-3 text-slate-300">Start free. Upgrade when your portfolio grows.</p>
              </>
            }
          />
        </div>

        <section aria-labelledby="faq-heading" className="mx-auto max-w-3xl px-4 py-20 sm:px-6">
          <h2 id="faq-heading" className="text-center text-3xl font-semibold tracking-tight">
            Questions
          </h2>
          <div className="mt-8 divide-y rounded-2xl border bg-card">
            {FAQ.map(({ question, answer }) => (
              <details key={question} className="px-5 py-4">
                <summary className="cursor-pointer rounded-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  {question}
                </summary>
                <p className="mt-2 text-sm text-muted-foreground">{answer}</p>
              </details>
            ))}
          </div>
          <p className="mt-4 text-center text-sm text-muted-foreground">
            Full details in the{" "}
            <Link href="/terms" className="underline underline-offset-4">
              Terms
            </Link>{" "}
            and{" "}
            <Link href="/refunds" className="underline underline-offset-4">
              Refund Policy
            </Link>
            .
          </p>
        </section>

        <section aria-labelledby="cta-heading" className="px-4 pb-20 sm:px-6">
          <div className="mx-auto max-w-5xl rounded-3xl bg-slate-950 bg-[radial-gradient(70%_100%_at_50%_0%,rgba(59,100,220,0.5),transparent_75%)] px-6 py-14 text-center text-white">
            <h2 id="cta-heading" className="text-3xl font-semibold tracking-tight">
              Bring your portfolio together
            </h2>
            <p className="mt-3 text-slate-300">
              Free for up to {PLANS.starter.limits.properties} properties. No card needed.
            </p>
            <Link href="/sign-up" className={`${SOLID} mt-7`}>
              Start free
            </Link>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
