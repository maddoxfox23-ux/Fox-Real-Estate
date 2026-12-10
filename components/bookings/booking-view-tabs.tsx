import Link from "next/link";
import { cn } from "@/lib/utils";
import {
  BOOKING_VIEW_LABELS,
  bookingViewSchema,
  type BookingView,
} from "@/lib/validations/booking";

export function BookingViewTabs({ active, saved }: { active: BookingView; saved?: string }) {
  return (
    <nav aria-label="Booking filters">
      <ul className="flex flex-wrap gap-2">
        {bookingViewSchema.options.map((view) => {
          const isActive = view === active;
          return (
            <li key={view}>
              <Link
                href={`/bookings?view=${view}${saved ? `&saved=${encodeURIComponent(saved)}` : ""}`}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "inline-flex h-10 items-center rounded-lg border bg-background px-3 text-sm outline-none hover:bg-muted focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 sm:h-8",
                  isActive && "border-primary bg-accent font-medium text-accent-foreground underline underline-offset-4",
                )}
              >
                {BOOKING_VIEW_LABELS[view]}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
