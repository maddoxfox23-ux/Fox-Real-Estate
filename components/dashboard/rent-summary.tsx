import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatCents } from "@/lib/format";
import type { RentSummary as RentSummaryData } from "@/lib/validations/lease";

export function RentSummary({ summary }: { summary: RentSummaryData }) {
  return (
    <section aria-label="Rent summary" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <Card size="sm">
        <CardHeader>
          <CardDescription>Occupied / vacant</CardDescription>
          <CardTitle className="text-2xl">
            {summary.occupiedCount} / {summary.vacantCount}
          </CardTitle>
        </CardHeader>
        <CardContent className="text-xs text-muted-foreground">
          {summary.longTermPropertyCount} long-term rental
          {summary.longTermPropertyCount === 1 ? "" : "s"}
        </CardContent>
      </Card>
      <Card size="sm">
        <CardHeader>
          <CardDescription>Monthly rent roll</CardDescription>
          <CardTitle className="text-2xl">{formatCents(summary.monthlyRentRollCents)}</CardTitle>
        </CardHeader>
      </Card>
      <Card size="sm">
        <CardHeader>
          <CardDescription>Overdue leases</CardDescription>
          <CardTitle className="text-2xl">{summary.overdueCount}</CardTitle>
        </CardHeader>
      </Card>
      <Card size="sm">
        <CardHeader>
          <CardDescription>Outstanding rent</CardDescription>
          <CardTitle className="text-2xl">{formatCents(summary.outstandingCents)}</CardTitle>
        </CardHeader>
      </Card>
    </section>
  );
}
