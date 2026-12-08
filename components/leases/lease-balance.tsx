import { StatCard, STAT_GRID } from "@/components/dashboard/stat-card";
import { OverdueBadge } from "@/components/leases/lease-status-badge";
import { formatCents, formatDate, formatMonth } from "@/lib/format";
import type { LeaseBalance as LeaseBalanceData } from "@/lib/validations/lease";

export function LeaseBalance({ balance }: { balance: LeaseBalanceData }) {
  return (
    <section aria-label="Lease balance" className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-lg font-semibold tracking-tight">{formatMonth(balance.periodMonth)}</h2>
        {balance.isOverdue ? <OverdueBadge /> : null}
      </div>
      <div className={STAT_GRID}>
        <StatCard label="Rent due this month" value={formatCents(balance.rentDueThisMonthCents)} />
        <StatCard label="Paid this month" value={formatCents(balance.paidThisMonthCents)} />
        <StatCard
          label="Outstanding"
          value={formatCents(balance.outstandingCents)}
          tone={balance.outstandingCents > 0 ? "warning" : "neutral"}
          helper={balance.outstandingCents > 0 ? "Still to collect" : "Nothing outstanding"}
        />
        <StatCard
          label="Past due"
          value={formatCents(balance.pastDueCents)}
          tone={balance.pastDueCents > 0 ? "danger" : "neutral"}
          helper={balance.pastDueCents > 0 ? "Overdue from earlier months" : "Nothing past due"}
        />
      </div>
      <p className="text-sm text-muted-foreground">
        Next due date: {balance.nextDueDate ? formatDate(balance.nextDueDate) : "—"}
      </p>
    </section>
  );
}
