import { Badge } from "@/components/ui/badge";
import { TONE_BADGE } from "@/components/dashboard/stat-card";
import { cn } from "@/lib/utils";
import type { StoredBookingStatus } from "@/lib/validations/booking";

// Keyed by plain string so it stays valid for every status the database can hold.
const LABELS: Record<string, string> = {
  confirmed: "Confirmed",
  cancelled: "Cancelled",
  pending_payment: "Pending payment",
  expired: "Expired",
};

export function BookingStatusBadge({ status }: { status: StoredBookingStatus }) {
  const key: string = status;
  const label = LABELS[key] ?? key;
  if (key === "pending_payment") {
    return <Badge variant="outline" className={cn("border-transparent", TONE_BADGE.warning)}>{label}</Badge>;
  }
  if (key === "expired") {
    return <Badge variant="secondary" className="text-muted-foreground">{label}</Badge>;
  }
  return <Badge variant={key === "confirmed" ? "default" : "outline"}>{label}</Badge>;
}
