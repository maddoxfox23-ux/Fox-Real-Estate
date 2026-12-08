import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { OverdueBadge } from "@/components/leases/lease-status-badge";
import { formatCents, formatDate, formatMonth } from "@/lib/format";
import type { LeaseBalance as LeaseBalanceData } from "@/lib/validations/lease";

export function LeaseBalance({ balance }: { balance: LeaseBalanceData }) {
  return (
    <section aria-label="Lease balance" className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-lg font-semibold">{formatMonth(balance.periodMonth)}</h2>
        {balance.isOverdue ? <OverdueBadge /> : null}
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card size="sm">
          <CardHeader>
            <CardDescription>Rent due this month</CardDescription>
            <CardTitle className="text-xl">{formatCents(balance.rentDueThisMonthCents)}</CardTitle>
          </CardHeader>
        </Card>
        <Card size="sm">
          <CardHeader>
            <CardDescription>Paid this month</CardDescription>
            <CardTitle className="text-xl">{formatCents(balance.paidThisMonthCents)}</CardTitle>
          </CardHeader>
        </Card>
        <Card size="sm">
          <CardHeader>
            <CardDescription>Outstanding</CardDescription>
            <CardTitle className="text-xl">{formatCents(balance.outstandingCents)}</CardTitle>
          </CardHeader>
        </Card>
        <Card size="sm">
          <CardHeader>
            <CardDescription>Past due</CardDescription>
            <CardTitle className="text-xl">{formatCents(balance.pastDueCents)}</CardTitle>
          </CardHeader>
        </Card>
      </div>
      <p className="text-sm text-muted-foreground">
        Next due date: {balance.nextDueDate ? formatDate(balance.nextDueDate) : "—"}
      </p>
    </section>
  );
}
