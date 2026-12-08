import Link from "next/link";
import { cn } from "@/lib/utils";
import {
  BOOKING_VIEW_LABELS,
  bookingViewSchema,
  type BookingView,
} from "@/lib/validations/booking";

export function BookingViewTabs({ active }: { active: BookingView }) {
  return (
    <nav aria-label="Booking filters">
      <ul className="flex flex-wrap gap-2">
        {bookingViewSchema.options.map((view) => {
          const isActive = view === active;
          return (
            <li key={view}>
              <Link
                href={`/bookings?view=${view}`}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "inline-flex h-8 items-center rounded-lg border px-3 text-sm hover:bg-muted",
                  isActive && "border-foreground bg-muted font-medium underline underline-offset-4",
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
