import Link from "next/link";
import { BUSINESS } from "@/components/legal/business-details";
import { cn } from "@/lib/utils";

const LINKS = [
  { href: "/privacy", label: "Privacy" },
  { href: "/terms", label: "Terms" },
  { href: "/refunds", label: "Refunds" },
  { href: "/cookies", label: "Cookies" },
];

const LINK_CLASS =
  "rounded-sm underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring";

export function SiteFooter({ className }: { className?: string }) {
  return (
    <footer className={cn("border-t px-4 py-4 text-xs text-muted-foreground", className)}>
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <p>
          &copy; {new Date().getFullYear()} {BUSINESS.name}
        </p>
        <nav aria-label="Legal">
          <ul className="flex flex-wrap gap-x-4 gap-y-1">
            {LINKS.map((link) => (
              <li key={link.href}>
                <Link href={link.href} className={LINK_CLASS}>
                  {link.label}
                </Link>
              </li>
            ))}
            <li>
              <a href={`mailto:${BUSINESS.contactEmail}`} className={LINK_CLASS}>
                Contact
              </a>
            </li>
          </ul>
        </nav>
      </div>
    </footer>
  );
}
