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
      <ul className="flex gap-1 border-b">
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
                  "-mb-px inline-flex h-10 items-center border-b-2 border-transparent px-3 text-sm text-muted-foreground hover:text-foreground",
                  isActive && "border-primary font-semibold text-foreground",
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
