import { Badge } from "@/components/ui/badge";
import { TONE_BADGE } from "@/components/dashboard/stat-card";
import { EmptyState, TD, TH, THEAD, TR, TABLE, TableWrap } from "@/components/layout/data-table";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";

export type BookingEmailLogEntry = {
  emailType: string;
  status: string;
  sentAt: string | null;
  attempts: number;
};

const TYPE_LABELS: Record<string, string> = {
  confirmation: "Booking confirmation",
  pre_arrival: "Pre-arrival reminder",
  checkin_instructions: "Check-in instructions",
  check_in: "Check-in instructions",
  thank_you: "Thank-you message",
  post_stay: "Thank-you message",
  cancellation: "Cancellation notice",
  owner_notification: "New booking alert to you",
};

const STATUS_LABELS: Record<string, string> = {
  sent: "Sent",
  queued: "Scheduled",
  pending: "Scheduled",
  failed: "Failed",
  skipped: "Skipped",
};

function humanize(value: string): string {
  const text = value.replace(/_/g, " ").trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function StatusBadge({ status }: { status: string }) {
  const label = STATUS_LABELS[status] ?? humanize(status);
  if (status === "sent") return <Badge variant="outline" className={cn("border-transparent", TONE_BADGE.success)}>{label}</Badge>;
  if (status === "failed") return <Badge variant="outline" className={cn("border-transparent", TONE_BADGE.danger)}>{label}</Badge>;
  if (status === "queued" || status === "pending") return <Badge variant="outline" className={cn("border-transparent", TONE_BADGE.warning)}>{label}</Badge>;
  return <Badge variant="secondary">{label}</Badge>;
}

export function BookingEmailLog({ entries }: { entries: BookingEmailLogEntry[] }) {
  if (entries.length === 0) {
    return (
      <EmptyState
        title="No emails yet"
        description="Emails to this guest, such as the confirmation and reminders, will be listed here once they are sent or scheduled."
      />
    );
  }
  return (
    <TableWrap>
      <table className={`${TABLE} min-w-[420px]`}>
        <caption className="sr-only">Emails for this booking</caption>
        <thead className={THEAD}>
          <tr>
            <th scope="col" className={TH}>Email</th>
            <th scope="col" className={TH}>Status</th>
            <th scope="col" className={TH}>Sent</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((entry) => (
            <tr key={entry.emailType} className={TR}>
              <th scope="row" className={`${TD} text-left font-medium`}>
                {TYPE_LABELS[entry.emailType] ?? humanize(entry.emailType)}
              </th>
              <td className={TD}>
                <StatusBadge status={entry.status} />
                {entry.status === "failed" && entry.attempts > 0 ? (
                  <span className="ml-2 text-xs text-muted-foreground">
                    {entry.attempts} {entry.attempts === 1 ? "attempt" : "attempts"}
                  </span>
                ) : null}
              </td>
              <td className={`${TD} whitespace-nowrap`}>
                {entry.sentAt ? formatDate(entry.sentAt) : "Not sent yet"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </TableWrap>
  );
}
