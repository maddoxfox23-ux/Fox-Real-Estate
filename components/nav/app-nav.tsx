"use client";

import type { ComponentProps } from "react";
import Link from "next/link";
import { AccountSwitcher, type SwitcherAccount } from "@/components/nav/account-switcher";
import { usePathname } from "next/navigation";
import { UserButton } from "@clerk/nextjs";
import { cn } from "@/lib/utils";

const LINKS = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/tenants", label: "Tenants" },
  { href: "/leases", label: "Leases" },
  { href: "/bookings", label: "Bookings" },
  { href: "/expenses", label: "Expenses" },
  { href: "/reports", label: "Reports" },
  { href: "/account", label: "Account" },
];

type AppNavProps = {
  accounts?: SwitcherAccount[];
  switchAccountAction?: ComponentProps<typeof AccountSwitcher>["action"];
};

export function AppNav({ accounts = [], switchAccountAction }: AppNavProps) {
  const pathname = usePathname();
  return (
    <header className="border-b bg-background">
      <nav
        aria-label="Main"
        className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4"
      >
        <div className="flex items-center gap-6">
          <Link href="/dashboard" className="text-base font-semibold">
            Portfolio
          </Link>
          <ul className="flex items-center gap-4">
            {LINKS.map((link) => {
              const active = pathname === link.href || pathname.startsWith(`${link.href}/`);
              return (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "text-sm text-muted-foreground hover:text-foreground",
                      active && "font-medium text-foreground underline underline-offset-8",
                    )}
                  >
                    {link.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
        <div className="flex items-center gap-3">
          {switchAccountAction ? (
            <AccountSwitcher accounts={accounts} action={switchAccountAction} />
          ) : null}
          <UserButton />
        </div>
      </nav>
    </header>
  );
}
