import { DashboardSection, StatCard } from "@/components/dashboard/stat-card";
import { formatUSD } from "@/lib/format";
import { PROPERTY_TYPE_LABELS, propertyTypeSchema } from "@/lib/validations/property";
import type { Enums } from "@/src/types/supabase";

export type PortfolioSummaryData = {
  totalCurrentValue: number;
  totalPurchasePrice: number;
  propertyCount: number;
  countByType: Record<Enums<"property_type">, number>;
};

export function PortfolioSummary({ summary }: { summary: PortfolioSummaryData }) {
  return (
    <DashboardSection label="Portfolio summary" heading="Portfolio">
      <StatCard
        label="Total current value"
        value={formatUSD(summary.totalCurrentValue)}
        helper="Sold properties excluded"
      />
      <StatCard
        label="Total purchase price"
        value={formatUSD(summary.totalPurchasePrice)}
        helper="Original cost basis"
      />
      <StatCard label="Properties" value={summary.propertyCount} helper="Sold properties excluded" />
      <StatCard label="By type">
        <ul className="grid gap-0.5 text-sm">
          {propertyTypeSchema.options.map((type) => (
            <li key={type} className="flex justify-between gap-2">
              <span className="text-muted-foreground">{PROPERTY_TYPE_LABELS[type]}</span>
              <span className="font-semibold tabular-nums">{summary.countByType[type] ?? 0}</span>
            </li>
          ))}
        </ul>
      </StatCard>
    </DashboardSection>
  );
}
