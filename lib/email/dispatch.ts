import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isEmailConfigured, sendEmail } from "@/lib/email/resend";
import { renderEmail } from "@/lib/email/templates";

export type DispatchCounts = { claimed: number; sent: number; failed: number; skipped: number };

type Admin = ReturnType<typeof createSupabaseAdminClient>;

async function mark(
  admin: Admin,
  bookingId: string,
  emailType: string,
  ok: boolean | null,
  providerId: string | null,
  error: string | null,
): Promise<void> {
  const { error: markError } = await admin.rpc("mark_email_result", {
    p_booking_id: bookingId,
    p_email_type: emailType,
    p_ok: ok,
    p_provider_id: providerId,
    p_error: error,
  });
  if (markError) console.error("[email dispatch] mark_email_result", markError);
}

/**
 * Claims up to `limit` due emails, sends them through Resend and records each result.
 * Never logs guest names, addresses or message bodies.
 */
export async function sendDueEmails(limit = 25): Promise<DispatchCounts> {
  const counts: DispatchCounts = { claimed: 0, sent: 0, failed: 0, skipped: 0 };

  // Do not claim (and burn retry attempts) when sending cannot work.
  if (!isEmailConfigured()) {
    console.error("[email dispatch] RESEND_API_KEY or EMAIL_FROM is not set; nothing sent");
    return counts;
  }

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.rpc("claim_due_emails", { p_limit: limit });
  if (error) {
    console.error("[email dispatch] claim_due_emails", error);
    throw new Error("Could not claim due emails");
  }

  const rows = data ?? [];
  counts.claimed = rows.length;

  for (const row of rows) {
    try {
      if (!row.to_email) {
        await mark(admin, row.booking_id, row.email_type, null, null, "No recipient address");
        counts.skipped += 1;
        continue;
      }

      const rendered = renderEmail(row);
      const result = await sendEmail({
        to: rendered.to,
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
        idempotencyKey: `${row.booking_id}:${row.email_type}`,
      });

      if (result.ok) {
        await mark(admin, row.booking_id, row.email_type, true, result.id, null);
        counts.sent += 1;
      } else {
        console.error("[email dispatch] send failed", {
          bookingId: row.booking_id,
          emailType: row.email_type,
          attempts: row.attempts,
          reason: result.error,
        });
        await mark(admin, row.booking_id, row.email_type, false, null, result.error);
        counts.failed += 1;
      }
    } catch (rowError) {
      console.error("[email dispatch] unexpected error", {
        bookingId: row.booking_id,
        emailType: row.email_type,
        name: rowError instanceof Error ? rowError.name : "unknown",
      });
      counts.failed += 1;
      try {
        await mark(admin, row.booking_id, row.email_type, false, null, "Unexpected error while sending");
      } catch {
        // Row stays 'sending'; the database retries it after 15 minutes.
      }
    }
  }

  return counts;
}
