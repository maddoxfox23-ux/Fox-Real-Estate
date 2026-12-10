import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter } from "@/components/legal/site-footer";
import { buttonVariants } from "@/components/ui/button";

// Public pages stay out of search engines until the owner decides otherwise (phase-5 decided defaults).
export const metadata: Metadata = {
  title: { default: "Stays", template: "%s | Stays" },
  robots: { index: false, follow: false },
};

export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-primary-foreground"
      >
        Skip to main content
      </a>
      <header className="border-b bg-card">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-4 sm:px-6">
          <Link
            href="/"
            className="rounded-md text-lg font-semibold tracking-tight text-primary outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            Portfolio
          </Link>
          <nav aria-label="Main" className="flex items-center gap-1 sm:gap-2">
            <Link href="/stays" className={buttonVariants({ variant: "ghost" })}>
              Browse stays
            </Link>
            <Link href="/sign-in" className={buttonVariants({ variant: "outline" })}>
              Staff sign in
            </Link>
          </nav>
        </div>
      </header>
      <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 outline-none sm:px-6 sm:py-8">
        {children}
      </main>
      <SiteFooter />
    </div>
  );
}
