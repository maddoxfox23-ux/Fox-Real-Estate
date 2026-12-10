import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@clerk/nextjs/server";
import { Building2, CalendarDays, Receipt } from "lucide-react";
import { SiteFooter } from "@/components/legal/site-footer";
import { buttonVariants } from "@/components/ui/button";

const FEATURES = [
  {
    icon: Building2,
    title: "Long-term rentals",
    body: "Keep properties, tenants and leases together, and see rent due at a glance.",
  },
  {
    icon: CalendarDays,
    title: "Short-term bookings",
    body: "Track vacation-rental stays on a calendar or list, with guests and payments.",
  },
  {
    icon: Receipt,
    title: "Expenses and reports",
    body: "Log costs by property and get clear income and profit reports for any period.",
  },
];

export default async function Home() {
  const { userId } = await auth();
  if (userId) redirect("/dashboard");

  return (
    <div className="min-h-screen bg-background">
      <header className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
        <span className="text-lg font-semibold tracking-tight text-primary">Portfolio</span>
        <Link href="/sign-in" className={buttonVariants({ variant: "ghost" })}>
          Sign in
        </Link>
      </header>

      <main className="mx-auto max-w-5xl px-4 sm:px-6">
        <section className="flex flex-col items-center gap-6 py-16 text-center sm:py-24">
          <h1 className="text-3xl font-semibold tracking-tight sm:text-5xl">Portfolio</h1>
          <p className="max-w-xl text-base text-muted-foreground sm:text-lg">
            Portfolio management for rentals, short-term bookings, expenses and reports.
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <Link href="/stays" className={buttonVariants({ size: "lg" })}>
              Browse stays
            </Link>
            <Link href="/sign-in" className={buttonVariants({ size: "lg", variant: "outline" })}>
              Sign in
            </Link>
            <Link href="/sign-up" className={buttonVariants({ size: "lg", variant: "outline" })}>
              Create account
            </Link>
          </div>
        </section>

        <section aria-labelledby="features-heading" className="pb-20">
          <h2 id="features-heading" className="sr-only">
            Features
          </h2>
          <ul className="grid gap-4 sm:grid-cols-3">
            {FEATURES.map(({ icon: Icon, title, body }) => (
              <li key={title} className="rounded-xl border bg-card p-5">
                <Icon className="size-5 text-primary" aria-hidden="true" />
                <h3 className="mt-3 font-medium">{title}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{body}</p>
              </li>
            ))}
          </ul>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
