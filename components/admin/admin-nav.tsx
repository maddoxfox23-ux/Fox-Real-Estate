"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  LayoutGrid,
  Puzzle,
  ScrollText,
  ShieldCheck,
  SlidersHorizontal,
  Table2,
  Users,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

const ACTIVE_LINKS: { href: string; label: string; icon: LucideIcon; exact?: boolean }[] = [
  { href: "/admin", label: "Overview", icon: LayoutGrid, exact: true },
  { href: "/admin/roles", label: "Roles & permissions", icon: ShieldCheck },
  { href: "/admin/members", label: "Members", icon: Users },
  { href: "/admin/audit", label: "Audit log", icon: ScrollText },
  { href: "/admin/settings", label: "Settings hub", icon: SlidersHorizontal },
  { href: "/admin/health", label: "System health", icon: Activity },
  { href: "/admin/fields", label: "Custom fields", icon: Puzzle },
];

// Later phases: shown so the owner can see what is coming, but not clickable.
const SOON: { label: string; icon: LucideIcon }[] = [
  { label: "Views & forms", icon: Table2 },
];

/** Left menu on wide screens, a scrolling strip under the header on phones. */
export function AdminNav() {
  const pathname = usePathname();

  return (
    <nav aria-label="Admin" className="border-b bg-card md:border-b-0 md:border-r md:bg-card">
      <ul className="flex gap-1 overflow-x-auto p-2 md:grid md:overflow-visible md:p-3">
        {ACTIVE_LINKS.map((link) => {
          const active = link.exact
            ? pathname === link.href
            : pathname === link.href || pathname.startsWith(`${link.href}/`);
          const Icon = link.icon;
          return (
            <li key={link.href} className="shrink-0">
              <Link
                href={link.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium whitespace-nowrap outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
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
        {SOON.map((item) => {
          const Icon = item.icon;
          return (
            <li key={item.label} className="shrink-0">
              <span
                aria-disabled="true"
                className="flex cursor-not-allowed items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium whitespace-nowrap text-muted-foreground/60"
              >
                <Icon className="size-4 shrink-0" aria-hidden="true" />
                {item.label}
                <span className="rounded-full border px-1.5 py-0.5 text-[10px] font-medium leading-none">
                  Coming soon
                </span>
              </span>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
