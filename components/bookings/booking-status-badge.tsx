import { Badge } from "@/components/ui/badge";
import { BOOKING_STATUS_LABELS, type BookingStatus } from "@/lib/validations/booking";

export function BookingStatusBadge({ status }: { status: BookingStatus }) {
  return (
    <Badge variant={status === "confirmed" ? "default" : "outline"}>
      {BOOKING_STATUS_LABELS[status]}
    </Badge>
  );
}
