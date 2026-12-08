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

function cellLabel(day: CalendarDay): string {
  const base = longDate(day);
  const parts: string[] = [];
  if (day.night) {
    parts.push(
      `booked by ${day.night.guestName}${day.night.isCheckIn ? ", check-in" : ""}`,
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
    <div role="group" aria-label={`Booking calendar, ${monthLabel}`} className="grid gap-1">
      <div className="grid grid-cols-7 gap-1 text-center text-xs font-medium text-muted-foreground">
        {WEEKDAYS.map((w) => (
          <div key={w.long}>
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
                "flex min-h-20 flex-col gap-0.5 rounded-md border p-1.5 text-xs hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2",
                day.isPast && !day.night && "text-muted-foreground",
                day.night &&
                  "border-2 border-foreground bg-[repeating-linear-gradient(135deg,transparent,transparent_6px,var(--muted)_6px,var(--muted)_12px)]",
                day.isToday && "ring-2 ring-ring ring-offset-1",
              )}
            >
              <span className="flex items-center justify-between">
                <span className="font-semibold">{day.dayOfMonth}</span>
                {day.isToday ? <span className="text-[10px] uppercase">Today</span> : null}
              </span>
              {day.night ? (
                <>
                  <span className="font-medium">
                    {day.night.isCheckIn ? "Check-in" : "Booked"}
                  </span>
                  <span className="truncate">{day.night.guestName}</span>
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
  );
}
