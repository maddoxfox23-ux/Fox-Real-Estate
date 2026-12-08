import { cn } from "@/lib/utils";

export type UnavailableRange = { checkIn: string; checkOut: string };

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const DAY_MS = 86_400_000;

const pad = (n: number) => String(n).padStart(2, "0");

/** Every night that is taken. Check-out day is exclusive, so back-to-back stays leave it free. */
function blockedNights(ranges: UnavailableRange[]): Set<string> {
  const set = new Set<string>();
  for (const range of ranges) {
    const start = Date.parse(`${range.checkIn.slice(0, 10)}T00:00:00Z`);
    const end = Date.parse(`${range.checkOut.slice(0, 10)}T00:00:00Z`);
    if (Number.isNaN(start) || Number.isNaN(end)) continue;
    for (let t = start; t < end; t += DAY_MS) set.add(new Date(t).toISOString().slice(0, 10));
  }
  return set;
}

/** Marker used both in the grid and the legend: strikethrough + box, so color is never the only cue. */
const UNAVAILABLE_CLASS = "bg-muted text-muted-foreground line-through decoration-2 ring-1 ring-inset ring-border";

export function AvailabilityCalendar({
  ranges,
  today,
  months = 12,
}: {
  ranges: UnavailableRange[];
  /** "YYYY-MM-DD" */
  today: string;
  months?: number;
}) {
  const blocked = blockedNights(ranges);
  const startYear = Number(today.slice(0, 4));
  const startMonth = Number(today.slice(5, 7)) - 1;

  const grids = Array.from({ length: months }, (_, i) => {
    const monthIndex = startMonth + i;
    const year = startYear + Math.floor(monthIndex / 12);
    const month = monthIndex % 12;
    const firstWeekday = new Date(Date.UTC(year, month, 1)).getUTCDay();
    const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    return { year, month, firstWeekday, daysInMonth };
  });

  return (
    <div className="grid gap-4">
      <ul className="flex flex-wrap gap-x-5 gap-y-2 text-sm" aria-label="Legend">
        <li className="flex items-center gap-2">
          <span className="inline-flex size-7 items-center justify-center rounded-md border text-xs">12</span>
          Available
        </li>
        <li className="flex items-center gap-2">
          <span
            className={cn("inline-flex size-7 items-center justify-center rounded-md text-xs", UNAVAILABLE_CLASS)}
          >
            12
          </span>
          Unavailable (struck through)
        </li>
      </ul>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {grids.map(({ year, month, firstWeekday, daysInMonth }) => (
          <section
            key={`${year}-${month}`}
            aria-label={`${MONTH_NAMES[month]} ${year}`}
            className="rounded-xl border bg-card p-3"
          >
            <h3 className="mb-2 text-sm font-semibold">
              {MONTH_NAMES[month]} {year}
            </h3>
            <div className="grid grid-cols-7 gap-1 text-center text-xs">
              {WEEKDAYS.map((d) => (
                <span key={d} className="pb-1 text-muted-foreground" aria-hidden="true">
                  {d.slice(0, 2)}
                </span>
              ))}
              {Array.from({ length: firstWeekday }).map((_, i) => (
                <span key={`blank-${i}`} aria-hidden="true" />
              ))}
              {Array.from({ length: daysInMonth }, (_, i) => {
                const day = i + 1;
                const iso = `${year}-${pad(month + 1)}-${pad(day)}`;
                const isBlocked = blocked.has(iso);
                const isPast = iso < today;
                return (
                  <span
                    key={iso}
                    className={cn(
                      "flex aspect-square items-center justify-center rounded-md tabular-nums",
                      isBlocked ? UNAVAILABLE_CLASS : "border",
                      isPast && !isBlocked && "opacity-40",
                    )}
                  >
                    {day}
                    {isBlocked ? <span className="sr-only"> unavailable</span> : null}
                  </span>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
