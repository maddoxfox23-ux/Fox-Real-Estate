import { Badge } from "@/components/ui/badge";
import { LEASE_STATUS_LABELS, type LeaseStatus } from "@/lib/validations/lease";

export function LeaseStatusBadge({ status }: { status: LeaseStatus }) {
  return (
    <Badge variant={status === "active" ? "default" : status === "upcoming" ? "secondary" : "outline"}>
      {LEASE_STATUS_LABELS[status]}
    </Badge>
  );
}

export function OverdueBadge() {
  return <Badge variant="destructive">Overdue</Badge>;
}
