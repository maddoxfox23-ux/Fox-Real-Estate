"use client";

import { useEffect, useRef, useState, type ComponentProps } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { UserButton } from "@clerk/nextjs";
import {
  BarChart3,
  CalendarDays,
  Cog,
  CreditCard,
  FileText,
  LayoutDashboard,
  MenuIcon,
  Receipt,
  Settings,
  Users,
  XIcon,
  type LucideIcon,
} from "lucide-react";
import dynamic from "next/dynamic";
import type { SwitcherAccount } from "@/components/nav/account-switcher";
import { cn } from "@/lib/utils";

// Only loaded when the user has 2+ accounts (the switcher renders nothing otherwise).
const AccountSwitcher = dynamic(() =>
  import("@/components/nav/account-switcher").then((m) => m.AccountSwitcher),
);

const LINKS: { href: string; label: string; icon: LucideIcon }[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/tenants", label: "Tenants", icon: Users },
  { href: "/leases", label: "Leases", icon: FileText },
  { href: "/bookings", label: "Bookings", icon: CalendarDays },
  { href: "/expenses", label: "Expenses", icon: Receipt },
  { href: "/reports", label: "Reports", icon: BarChart3 },
  { href: "/account", label: "Account", icon: Settings },
];

type AppNavProps = {
  accounts?: SwitcherAccount[];
  switchAccountAction?: ComponentProps<typeof AccountSwitcher>["action"];
  /** Decided on the server; only controls whether the link is shown. The admin pages re-check access. */
  showAdminLink?: boolean;
  /** The account's menu settings, already ordered and without hidden items. Absent = the standard menu. */
  items?: { href: string; label: string }[];
};

/** Billing and Admin are fixed: they are not part of the account's menu settings. */
function FixedLinks({
  pathname,
  showAdminLink,
  onNavigate,
}: {
  pathname: string;
  showAdminLink: boolean;
  onNavigate?: () => void;
}) {
  const className =
    "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-[current=page]:bg-primary/10 aria-[current=page]:text-primary";
  return (
    <>
      <Link
        href="/billing"
        aria-current={pathname === "/billing" ? "page" : undefined}
        onClick={onNavigate}
        className={className}
      >
        <CreditCard className="size-4 shrink-0" aria-hidden="true" />
        Billing
      </Link>
      {showAdminLink ? (
        <Link href="/admin" onClick={onNavigate} className={className}>
          <Cog className="size-4 shrink-0" aria-hidden="true" />
          Admin
        </Link>
      ) : null}
    </>
  );
}

function NavLinks({
  links,
  pathname,
  onNavigate,
}: {
  links: typeof LINKS;
  pathname: string;
  onNavigate?: () => void;
}) {
  return (
    <ul className="grid gap-1">
      {links.map((link) => {
        const active = pathname === link.href || pathname.startsWith(`${link.href}/`);
        const Icon = link.icon;
        return (
          <li key={link.href}>
            <Link
              href={link.href}
              aria-current={active ? "page" : undefined}
              onClick={onNavigate}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
                active
                  ? "bg-primary/10 text-primary"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              <Icon className="size-4 shrink-0" aria-hidden="true" />
              {link.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function AppNav({
  accounts = [],
  switchAccountAction,
  showAdminLink = false,
  items,
}: AppNavProps) {
  const links = items
    ? items.flatMap((item) => {
        const link = LINKS.find((l) => l.href === item.href);
        return link ? [{ ...link, label: item.label }] : [];
      })
    : LINKS;
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  // Close the mobile menu after any navigation.
  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  // Escape closes the menu and returns focus to the toggle button.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  // Move focus into the panel when it opens.
  useEffect(() => {
    if (open) panelRef.current?.querySelector<HTMLElement>("a")?.focus();
  }, [open]);

  return (
    <>
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r bg-card md:flex">
        <div className="flex h-14 items-center px-5">
          <Link
            href="/dashboard"
            className="text-lg font-semibold tracking-tight text-primary outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Portfolio
          </Link>
        </div>
        <nav aria-label="Main" className="flex-1 overflow-y-auto px-3 py-2">
          <NavLinks links={links} pathname={pathname} />
        </nav>
        <div className="border-t px-3 py-2">
          <FixedLinks pathname={pathname} showAdminLink={showAdminLink} />
        </div>
        <div className="flex items-center justify-between gap-2 border-t p-3">
          {switchAccountAction ? (
            accounts.length > 1 ? (
              <AccountSwitcher accounts={accounts} action={switchAccountAction} />
            ) : null
          ) : (
            <span />
          )}
          <UserButton />
        </div>
      </aside>

      {/* Mobile top bar */}
      <header className="sticky top-0 z-30 border-b bg-card md:hidden">
        <div className="flex h-14 items-center justify-between px-4">
          <Link
            href="/dashboard"
            className="text-lg font-semibold tracking-tight text-primary outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Portfolio
          </Link>
          <div className="flex items-center gap-3">
            <UserButton />
            <button
              ref={buttonRef}
              type="button"
              aria-expanded={open}
              aria-controls="mobile-nav"
              aria-label={open ? "Close menu" : "Open menu"}
              onClick={() => setOpen((value) => !value)}
              className="inline-flex size-9 items-center justify-center rounded-lg border bg-background outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
            >
              {open ? (
                <XIcon className="size-5" aria-hidden="true" />
              ) : (
                <MenuIcon className="size-5" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
        <div
          id="mobile-nav"
          ref={panelRef}
          hidden={!open}
          className="absolute inset-x-0 top-full border-b bg-card p-3 shadow-md"
        >
          {open ? (
            <>
              <nav aria-label="Main">
                <NavLinks links={links} pathname={pathname} onNavigate={() => setOpen(false)} />
              </nav>
              <div className="mt-2 border-t pt-2">
                <FixedLinks
                  pathname={pathname}
                  showAdminLink={showAdminLink}
                  onNavigate={() => setOpen(false)}
                />
              </div>
              {switchAccountAction ? (
                <div className="mt-3 border-t pt-3">
                  {accounts.length > 1 ? (
                    <AccountSwitcher accounts={accounts} action={switchAccountAction} />
                  ) : null}
                </div>
              ) : null}
            </>
          ) : null}
        </div>
      </header>
    </>
  );
}
