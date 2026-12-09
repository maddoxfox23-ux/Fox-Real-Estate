import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { AdminJobName } from "@/src/types/supabase";

/**
 * Server-only. Records one run of a cron job or the Stripe webhook through the service-role RPC
 * record_job_run (confined use of the admin client).
 *
 * NEVER throws and never changes the caller's behavior: any failure is logged with a short label and ignored.
 * `summary` is numbers only (the database refuses anything else); `error` must be a short fixed label,
 * never an email, token, id or raw provider message.
 */
export async function recordJobRun(
  job: AdminJobName,
  startedAt: Date,
  outcome: { ok: boolean; summary?: Record<string, number>; error?: string | null },
): Promise<void> {
  try {
    const summary: Record<string, number> = {};
    for (const [name, value] of Object.entries(outcome.summary ?? {})) {
      if (Number.isFinite(value)) summary[name] = value;
    }
    const admin = createSupabaseAdminClient();
    const { error } = await admin.rpc("record_job_run", {
      p_job: job,
      p_started_at: startedAt.toISOString(),
      p_finished_at: new Date().toISOString(),
      p_ok: outcome.ok,
      p_summary: summary,
      p_error: outcome.error ? outcome.error.slice(0, 200) : null,
    });
    if (error) console.error("[job-runs] record failed", job, error.code ?? "unknown");
  } catch {
    console.error("[job-runs] record failed", job);
  }
}
