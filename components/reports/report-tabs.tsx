import Link from "next/link";
import { cn } from "@/lib/utils";

export type ReportTab = "pnl" | "portfolio";

const TABS: ReadonlyArray<{ value: ReportTab; label: string }> = [
  { value: "portfolio", label: "Portfolio" },
  { value: "pnl", label: "Property P&L" },
];

export function ReportTabs({
  active,
  period,
  propertyId,
}: {
  active: ReportTab;
  period?: string;
  propertyId?: string;
}) {
  return (
    <nav aria-label="Report type">
      <ul className="flex flex-wrap gap-2">
        {TABS.map((tab) => {
          const params = new URLSearchParams();
          params.set("tab", tab.value);
          if (period) params.set("period", period);
          if (tab.value === "pnl" && propertyId) params.set("propertyId", propertyId);
          const isActive = tab.value === active;
          return (
            <li key={tab.value}>
              <Link
                href={`/reports?${params.toString()}`}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "inline-flex h-8 items-center rounded-lg border px-3 text-sm hover:bg-muted",
                  isActive && "border-foreground bg-muted font-medium underline underline-offset-4",
                )}
              >
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
