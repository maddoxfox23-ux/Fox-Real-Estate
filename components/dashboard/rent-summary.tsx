import { DashboardSection, StatCard, TONE_TEXT } from "@/components/dashboard/stat-card";
import { formatCents } from "@/lib/format";
import type { RentSummary as RentSummaryData } from "@/lib/validations/lease";

export function RentSummary({ summary }: { summary: RentSummaryData }) {
  return (
    <DashboardSection label="Rent summary" heading="Rent">
      <StatCard
        label="Occupied / vacant"
        value={
          <>
            <span className={TONE_TEXT.success}>{summary.occupiedCount}</span> / {summary.vacantCount}
          </>
        }
        helper={`${summary.occupiedCount} occupied, ${summary.vacantCount} vacant across ${summary.longTermPropertyCount} long-term rental${summary.longTermPropertyCount === 1 ? "" : "s"}`}
      />
      <StatCard
        label="Monthly rent roll"
        value={formatCents(summary.monthlyRentRollCents)}
        helper="Expected rent each month"
      />
      <StatCard
        label="Overdue leases"
        value={summary.overdueCount}
        tone={summary.overdueCount > 0 ? "danger" : "neutral"}
        helper={summary.overdueCount > 0 ? "Overdue, needs attention" : "None overdue"}
      />
      <StatCard
        label="Outstanding rent"
        value={formatCents(summary.outstandingCents)}
        tone={summary.outstandingCents > 0 ? "warning" : "neutral"}
        helper={summary.outstandingCents > 0 ? "Balance due" : "Nothing owed"}
      />
    </DashboardSection>
  );
}
