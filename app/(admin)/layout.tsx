import type { Metadata } from "next";
import Link from "next/link";
import { ClerkProvider } from "@clerk/nextjs";
import { ArrowLeft, Cog } from "lucide-react";
import { getCurrentAccount } from "@/actions/accounts";
import { AdminNav } from "@/components/admin/admin-nav";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Toaster } from "@/components/ui/sonner";
import { requireAdmin } from "@/lib/auth/require-admin";

export const metadata: Metadata = {
  title: { default: "Admin", template: "%s | Admin" },
  robots: { index: false, follow: false },
};

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  // Redirects anyone without admin access to /dashboard before anything renders.
  const access = await requireAdmin();
  const account = await getCurrentAccount();

  return (
    <ClerkProvider>
      <div className="min-h-screen bg-background">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-primary-foreground"
        >
          Skip to main content
        </a>
        <header className="sticky top-0 z-30 border-b bg-card">
          <div className="flex min-h-14 flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2 md:px-6">
            <div className="flex items-center gap-2">
              <Cog className="size-5 text-primary" aria-hidden="true" />
              <span className="text-lg font-semibold tracking-tight text-primary">Admin</span>
              {account.ok ? (
                <span className="hidden text-sm text-muted-foreground sm:inline">
                  · {account.data.name}
                </span>
              ) : null}
              {access.isPlatformAdmin ? <Badge variant="secondary">Platform admin</Badge> : null}
            </div>
            <Link href="/dashboard" className={buttonVariants({ variant: "outline", size: "sm" })}>
              <ArrowLeft className="size-4" aria-hidden="true" />
              Back to app
            </Link>
          </div>
        </header>

        <div className="md:grid md:min-h-[calc(100vh-3.5rem)] md:grid-cols-[15rem_minmax(0,1fr)]">
          <AdminNav />
          <main id="main-content" tabIndex={-1} className="min-w-0 outline-none">
            <div className="mx-auto max-w-6xl px-4 py-6 md:px-8 md:py-8">{children}</div>
          </main>
        </div>
        <Toaster />
      </div>
    </ClerkProvider>
  );
}
