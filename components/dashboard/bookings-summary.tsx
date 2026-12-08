import Link from "next/link";
import { DashboardSection, StatCard } from "@/components/dashboard/stat-card";
import { formatCents, formatDate, formatMonth } from "@/lib/format";
import type { BookingSummary } from "@/lib/validations/booking";

export function BookingsSummaryCard({ summary }: { summary: BookingSummary }) {
  const monthLabel = formatMonth(`${summary.month}-01`);
  return (
    <DashboardSection label="Bookings summary" heading="Short-term bookings">
      <StatCard
        label={`Occupancy, ${monthLabel}`}
        value={`${summary.occupancyPct}%`}
        helper={`${summary.nightsBooked} of ${summary.availableNights} nights across ${summary.shortTermPropertyCount} short-term rental${summary.shortTermPropertyCount === 1 ? "" : "s"}`}
      />
      <StatCard
        label={`Booking revenue, ${monthLabel}`}
        value={formatCents(summary.revenueCents)}
        helper="Short-term rental income"
      />
      <StatCard
        label="Outstanding booking balances"
        value={formatCents(summary.outstandingCents)}
        tone={summary.outstandingCents > 0 ? "warning" : "neutral"}
        helper={`${summary.outstandingCount} booking${summary.outstandingCount === 1 ? "" : "s"} with a balance due`}
      />
      <StatCard label="Check-ins in the next 7 days">
        {summary.upcomingCheckIns.length === 0 ? (
          <p className="text-sm text-muted-foreground">No upcoming check-ins.</p>
        ) : (
          <ul className="grid gap-2 text-sm">
            {summary.upcomingCheckIns.map((c) => (
              <li key={c.bookingId} className="grid">
                <Link
                  href={`/bookings/${c.bookingId}`}
                  className="font-medium underline underline-offset-4"
                >
                  {c.guestName}
                </Link>
                <span className="text-xs text-muted-foreground">
                  at {c.propertyName}, {formatDate(c.checkIn)} ({c.nights} night
                  {c.nights === 1 ? "" : "s"})
                </span>
              </li>
            ))}
          </ul>
        )}
      </StatCard>
    </DashboardSection>
  );
}
