import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatCents, formatDate, formatMonth } from "@/lib/format";
import type { BookingSummary } from "@/lib/validations/booking";

export function BookingsSummaryCard({ summary }: { summary: BookingSummary }) {
  const monthLabel = formatMonth(`${summary.month}-01`);
  return (
    <section aria-label="Bookings summary" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <Card size="sm">
        <CardHeader>
          <CardDescription>Occupancy, {monthLabel}</CardDescription>
          <CardTitle className="text-2xl">{summary.occupancyPct}%</CardTitle>
        </CardHeader>
        <CardContent className="text-xs text-muted-foreground">
          {summary.nightsBooked} of {summary.availableNights} nights across{" "}
          {summary.shortTermPropertyCount} short-term rental
          {summary.shortTermPropertyCount === 1 ? "" : "s"}
        </CardContent>
      </Card>
      <Card size="sm">
        <CardHeader>
          <CardDescription>Booking revenue, {monthLabel}</CardDescription>
          <CardTitle className="text-2xl">{formatCents(summary.revenueCents)}</CardTitle>
        </CardHeader>
      </Card>
      <Card size="sm">
        <CardHeader>
          <CardDescription>Outstanding booking balances</CardDescription>
          <CardTitle className="text-2xl">{formatCents(summary.outstandingCents)}</CardTitle>
        </CardHeader>
        <CardContent className="text-xs text-muted-foreground">
          {summary.outstandingCount} booking{summary.outstandingCount === 1 ? "" : "s"} with a
          balance due
        </CardContent>
      </Card>
      <Card size="sm">
        <CardHeader>
          <CardDescription>Check-ins in the next 7 days</CardDescription>
        </CardHeader>
        <CardContent className="text-sm">
          {summary.upcomingCheckIns.length === 0 ? (
            <p className="text-muted-foreground">No upcoming check-ins.</p>
          ) : (
            <ul className="grid gap-1">
              {summary.upcomingCheckIns.map((c) => (
                <li key={c.bookingId}>
                  <Link
                    href={`/bookings/${c.bookingId}`}
                    className="font-medium underline underline-offset-4"
                  >
                    {c.guestName}
                  </Link>{" "}
                  <span className="text-muted-foreground">
                    at {c.propertyName}, {formatDate(c.checkIn)} ({c.nights} night
                    {c.nights === 1 ? "" : "s"})
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
