import { listMyAccounts, setActiveAccount } from "@/actions/accounts";
import { AppNav } from "@/components/nav/app-nav";

export default async function PagesLayout({ children }: { children: React.ReactNode }) {
  // Do not call ensureAccount here: it would create an account for a brand-new invitee before they accept.
  const result = await listMyAccounts();
  const accounts = result.ok ? result.data : [];

  return (
    <div className="min-h-screen bg-muted/30">
      <AppNav accounts={accounts} switchAccountAction={setActiveAccount} />
      <main className="mx-auto max-w-6xl px-4 py-8">{children}</main>
    </div>
  );
}
