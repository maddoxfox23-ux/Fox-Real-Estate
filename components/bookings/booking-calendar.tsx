import Link from "next/link";
import { cn } from "@/lib/utils";
import { formatMonth } from "@/lib/format";
import type { CalendarDay } from "@/lib/validations/booking";

const WEEKDAYS = [
  { short: "Sun", long: "Sunday" },
  { short: "Mon", long: "Monday" },
  { short: "Tue", long: "Tuesday" },
  { short: "Wed", long: "Wednesday" },
  { short: "Thu", long: "Thursday" },
  { short: "Fri", long: "Friday" },
  { short: "Sat", long: "Saturday" },
];

function longDate(day: CalendarDay): string {
  const [monthName, year] = formatMonth(day.date).split(" ");
  return `${monthName} ${day.dayOfMonth}, ${year}`;
}

/** True when the night belongs to an unpaid online hold. */
function isPendingNight(night: NonNullable<CalendarDay["night"]>): boolean {
  return night.pending === true;
}

function cellLabel(day: CalendarDay): string {
  const base = longDate(day);
  const parts: string[] = [];
  if (day.night) {
    parts.push(
      `${isPendingNight(day.night) ? "pending payment, " : ""}booked by ${day.night.guestName}${day.night.isCheckIn ? ", check-in" : ""}`,
    );
  } else {
    parts.push("available, start a booking");
  }
  if (day.checkOut) parts.push(`${day.checkOut.guestName} checks out`);
  return `${base}, ${parts.join(", ")}`;
}

export function BookingCalendar({
  propertyId,
  monthLabel,
  days,
}: {
  propertyId: string;
  monthLabel: string;
  days: CalendarDay[];
}) {
  const leading = days.length > 0 ? days[0].weekday : 0;

  return (
    <div className="grid gap-2">
      {/* Scrolls inside this box on narrow screens so the page itself never overflows. */}
      <div className="overflow-x-auto rounded-xl border bg-card p-2 shadow-sm sm:p-3">
        <div
          role="group"
          aria-label={`Booking calendar, ${monthLabel}`}
          className="grid min-w-[600px] gap-1"
        >
          <div className="grid grid-cols-7 gap-1 text-center text-xs font-medium text-muted-foreground">
            {WEEKDAYS.map((w) => (
              <div key={w.long} className="py-1">
                <abbr title={w.long} className="no-underline">
                  {w.short}
                </abbr>
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {Array.from({ length: leading }, (_, i) => (
              <div key={`blank-${i}`} aria-hidden="true" className="min-h-20" />
            ))}
            {days.map((day) => {
              const href = day.night
                ? `/bookings/${day.night.bookingId}`
                : `/bookings/new?propertyId=${propertyId}&checkIn=${day.date}`;
              return (
                <Link
                  key={day.date}
                  href={href}
                  aria-label={cellLabel(day)}
                  aria-current={day.isToday ? "date" : undefined}
                  className={cn(
                    "flex min-h-20 min-w-0 flex-col gap-0.5 rounded-lg border p-1.5 text-xs outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/60",
                    day.isPast && !day.night && "text-muted-foreground",
                    day.night &&
                      "border-primary/60 bg-accent text-accent-foreground hover:bg-accent/70",
                    day.isToday && "border-2 border-primary ring-2 ring-primary/30",
                  )}
                >
                  <span className="flex items-center justify-between gap-1">
                    <span
                      className={cn(
                        "font-semibold",
                        day.isToday &&
                          "inline-flex size-6 items-center justify-center rounded-full bg-primary text-primary-foreground",
                      )}
                    >
                      {day.dayOfMonth}
                    </span>
                    {day.isToday ? (
                      <span className="text-[10px] font-semibold uppercase">Today</span>
                    ) : null}
                  </span>
                  {day.night ? (
                    <>
                      <span className="rounded bg-primary px-1 py-0.5 text-[11px] font-semibold text-primary-foreground">
                        {isPendingNight(day.night)
                          ? "Pending payment"
                          : day.night.isCheckIn
                            ? "Check-in"
                            : "Booked"}
                      </span>
                      <span className="truncate font-medium">{day.night.guestName}</span>
                    </>
                  ) : (
                    <span className="text-muted-foreground">Available</span>
                  )}
                  {day.checkOut ? (
                    <span className="truncate italic">Out: {day.checkOut.guestName}</span>
                  ) : null}
                </Link>
              );
            })}
          </div>
        </div>
      </div>
      <p className="text-xs text-muted-foreground sm:hidden">Swipe sideways to see the whole month.</p>
    </div>
  );
}
