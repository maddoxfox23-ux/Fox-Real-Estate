import { unstable_rethrow } from "next/navigation";
import { ClerkProvider } from "@clerk/nextjs";
import { listMyAccounts, setActiveAccount } from "@/actions/accounts";
import { getNavSettings } from "@/actions/views";
import { SiteFooter } from "@/components/legal/site-footer";
import { AppNav } from "@/components/nav/app-nav";
import { orderNavItems } from "@/components/nav/nav-order";
import { Toaster } from "@/components/ui/sonner";
import { getMyAdminAccess } from "@/lib/auth/require-admin";

async function canShowAdminLink(): Promise<boolean> {
  try {
    const access = await getMyAdminAccess();
    return access.canAccessAdmin;
  } catch {
    // Never break the main app over the admin link; hide it instead.
    return false;
  }
}

/** undefined = show the standard menu. */
async function loadNavItems(): Promise<{ href: string; label: string }[] | undefined> {
  try {
    const result = await getNavSettings();
    if (!result.ok || !result.data) return undefined;
    return orderNavItems(result.data)
      .filter((item) => !item.hidden)
      .map((item) => ({ href: `/${item.key}`, label: item.label }));
  } catch (error) {
    unstable_rethrow(error);
    return undefined;
  }
}

export default async function PagesLayout({ children }: { children: React.ReactNode }) {
  // Do not call ensureAccount here: it would create an account for a brand-new invitee before they accept.
  const [result, showAdminLink, navItems] = await Promise.all([
    listMyAccounts(),
    canShowAdminLink(),
    loadNavItems(),
  ]);
  const accounts = result.ok ? result.data : [];

  return (
    <ClerkProvider>
      <div className="min-h-screen bg-background">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-primary-foreground"
        >
          Skip to main content
        </a>
        <AppNav
          accounts={accounts}
          switchAccountAction={setActiveAccount}
          showAdminLink={showAdminLink}
          items={navItems}
        />
        <main id="main-content" tabIndex={-1} className="md:pl-60">
          <div className="mx-auto max-w-7xl px-4 py-6 outline-none md:px-8 md:py-8">{children}</div>
        </main>
        <div className="md:pl-60">
          <SiteFooter />
        </div>
        <Toaster />
      </div>
    </ClerkProvider>
  );
}
