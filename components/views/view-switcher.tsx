import Link from "next/link";
import type { ListViewSetup } from "@/components/views/load-list-view";
import { cn } from "@/lib/utils";

/** Plain links, no client code. Renders nothing when no saved view applies to this user. */
export function ViewSwitcher({
  path,
  param = "view",
  keep = {},
  saved,
}: {
  path: string;
  param?: string;
  /** Other URL values (tab, filters) to carry over. */
  keep?: Record<string, string>;
  saved: ListViewSetup;
}) {
  if (saved.views.length === 0) return null;
  const options = [{ id: "standard", name: "Standard" }, ...saved.views];
  const activeId = saved.active?.id ?? "standard";

  return (
    <nav aria-label="Saved views" className="flex flex-wrap items-center gap-2 text-sm">
      <span className="text-muted-foreground">View:</span>
      <ul className="flex flex-wrap gap-2">
        {options.map((option) => (
          <li key={option.id}>
            <Link
              href={`${path}?${new URLSearchParams({ ...keep, [param]: option.id })}`}
              aria-current={option.id === activeId ? "true" : undefined}
              className={cn(
                "inline-flex h-10 items-center rounded-lg border bg-background px-3 outline-none hover:bg-muted focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 sm:h-8",
                option.id === activeId &&
                  "border-primary bg-accent font-medium text-accent-foreground underline underline-offset-4",
              )}
            >
              {option.name}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
