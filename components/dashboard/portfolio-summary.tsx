import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
    <section aria-label="Portfolio summary" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <Card size="sm">
        <CardHeader>
          <CardDescription>Total current value</CardDescription>
          <CardTitle className="text-2xl">{formatUSD(summary.totalCurrentValue)}</CardTitle>
        </CardHeader>
      </Card>
      <Card size="sm">
        <CardHeader>
          <CardDescription>Total purchase price</CardDescription>
          <CardTitle className="text-2xl">{formatUSD(summary.totalPurchasePrice)}</CardTitle>
        </CardHeader>
      </Card>
      <Card size="sm">
        <CardHeader>
          <CardDescription>Properties</CardDescription>
          <CardTitle className="text-2xl">{summary.propertyCount}</CardTitle>
        </CardHeader>
        <CardContent className="text-xs text-muted-foreground">Sold properties excluded</CardContent>
      </Card>
      <Card size="sm">
        <CardHeader>
          <CardDescription>By type</CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="grid gap-1 text-sm">
            {propertyTypeSchema.options.map((type) => (
              <li key={type} className="flex justify-between gap-2">
                <span>{PROPERTY_TYPE_LABELS[type]}</span>
                <span className="font-medium">{summary.countByType[type] ?? 0}</span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </section>
  );
}
