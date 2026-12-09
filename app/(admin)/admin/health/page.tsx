import type { Metadata } from "next";
import { getSystemHealth } from "@/actions/admin-settings";
import { formatWhen } from "@/components/admin/admin-shared";
import { HealthCard } from "@/components/admin/health-card";
import { RefreshButton } from "@/components/admin/refresh-button";
import { StatusPill, type PillTone } from "@/components/admin/status-pill";
import { TABLE, TD, TH, THEAD, TR, TableWrap } from "@/components/layout/data-table";
import { PageHeader } from "@/components/layout/page-header";
import { Card } from "@/components/ui/card";
import { ErrorCard } from "@/components/ui/error-card";
import { requireAdmin } from "@/lib/auth/require-admin";
import type { SystemHealth } from "@/lib/validations/admin-settings-types";

export const metadata: Metadata = { title: "System health" };

const STALE_AFTER_MS = 36 * 60 * 60 * 1000;

type JobKey = "expire-holds" | "send-emails" | "maintenance" | "stripe-webhook";

const JOBS: Array<{ key: JobKey; label: string; help: string; checkStale: boolean }> = [
  {
    key: "expire-holds",
    label: "Release unpaid holds",
    help: "Frees dates when a guest starts paying but never finishes.",
    checkStale: true,
  },
  {
    key: "send-emails",
    label: "Send guest emails",
    help: "Sends booking confirmations, reminders and thank-you emails.",
    checkStale: true,
  },
  {
    key: "maintenance",
    label: "Daily clean-up",
    help: "Erases old guest details after the retention period and tidies expired holds.",
    checkStale: true,
  },
  {
    key: "stripe-webhook",
    label: "Payment notifications",
    help: "Receives confirmations from Stripe when a guest pays. Only runs when someone pays.",
    checkStale: false,
  },
];

function describeJob(
  job: NonNullable<SystemHealth["jobs"]>[JobKey] | undefined,
  checkStale: boolean,
  now: number,
): { tone: PillTone; label: string } {
  if (!job || !job.finishedAt) return { tone: "neutral", label: "Never run" };
  if (!job.ok) return { tone: "danger", label: "Failed" };
  if (checkStale) {
    const lastSuccess = job.lastSuccessAt ? new Date(job.lastSuccessAt).getTime() : NaN;
    if (Number.isNaN(lastSuccess) || now - lastSuccess > STALE_AFTER_MS) {
      return { tone: "warning", label: "Stale" };
    }
  }
  return { tone: "ok", label: "Success" };
}

export default async function AdminHealthPage() {
  await requireAdmin();
  const result = await getSystemHealth();
  const now = Date.now();

  const header = (
    <PageHeader
      title="System health"
      description="A quick check that the platform behind your portfolio is working. Times are shown in UTC."
      actions={<RefreshButton />}
    />
  );

  if (!result.ok) {
    return (
      <div className="grid gap-6">
        {header}
        <ErrorCard title="We couldn't load the health checks" message={result.error} />
      </div>
    );
  }

  const health = result.data;
  const stripe = health.lastStripeEvent;
  const failed = health.emails.failedLast7Days;
  const jobs = health.jobs;
  const config = health.config;

  return (
    <div className="grid gap-6">
      {header}

      <div className="grid gap-4 md:grid-cols-2">
        <HealthCard
          title="Database"
          tone={health.db === "ok" ? "ok" : "danger"}
          statusLabel={health.db === "ok" ? "OK" : "Problem"}
          meaning="Where all your properties, bookings and payments are stored."
          ifProblem="Wait a minute and press Refresh. If it stays red, your data is safe but the app may be unavailable. Contact support."
        >
          <p>{health.db === "ok" ? "The database is responding." : "The database is not responding."}</p>
        </HealthCard>

        <HealthCard
          title="Payments"
          tone={stripe ? "ok" : "neutral"}
          statusLabel={stripe ? "Receiving" : "No events yet"}
          meaning="Stripe tells this app when a guest has paid. This shows the most recent message it received."
          ifProblem="If guests say they paid but bookings stay unpaid, check the Stripe webhook settings in your Stripe dashboard."
        >
          {stripe ? (
            <>
              <p>
                Last payment event: <span className="font-medium">{stripe.type}</span>
              </p>
              <p className="text-muted-foreground">{formatWhen(stripe.at)}</p>
              {stripe.scope === "account" ? (
                <p className="text-muted-foreground">Showing events for this account only.</p>
              ) : (
                <p className="text-muted-foreground">Showing the latest event across the whole platform.</p>
              )}
            </>
          ) : (
            <p>No payment events have been received yet.</p>
          )}
        </HealthCard>

        <HealthCard
          title="Emails"
          tone={failed > 0 ? "warning" : "ok"}
          statusLabel={failed > 0 ? "Needs attention" : "OK"}
          meaning="Guest emails (confirmations, reminders, thank-yous) are queued and sent in the background."
          ifProblem="Failed emails are retried a few times. If failures keep appearing, check the email sender settings or ask support to look at the email log."
        >
          <p>
            Waiting to be sent: <span className="font-medium">{health.emails.pending}</span>
          </p>
          <p>
            Failed in the last 7 days: <span className="font-medium">{failed}</span>
            {failed > 0 ? " (needs attention)" : ""}
          </p>
          <p className="text-muted-foreground">
            Last email sent: {health.emails.lastSentAt ? formatWhen(health.emails.lastSentAt) : "none yet"}
          </p>
        </HealthCard>

        <HealthCard
          title="Booking holds"
          tone="ok"
          statusLabel="OK"
          meaning="A hold keeps dates for a guest while they pay. Unpaid holds are released automatically after about 30 minutes."
          ifProblem="A number that keeps growing means holds are not being released. Check the scheduled jobs below."
        >
          <p>
            Unpaid holds right now: <span className="font-medium">{health.holds.activePendingPayments}</span>
          </p>
        </HealthCard>
      </div>

      {jobs ? (
        <section aria-label="Scheduled jobs" className="grid gap-3">
          <div className="grid gap-1">
            <h2 className="text-lg font-semibold tracking-tight">Scheduled jobs</h2>
            <p className="max-w-3xl text-sm text-muted-foreground">
              Background tasks that run on their own. &quot;Stale&quot; means a job hasn&apos;t succeeded in
              more than 36 hours. If a job is failed or stale, check that the schedule is set up in your
              hosting dashboard and look at the error text.
            </p>
          </div>
          <TableWrap>
            <table className={`${TABLE} min-w-[760px]`}>
              <caption className="sr-only">Scheduled jobs and when they last ran</caption>
              <thead className={THEAD}>
                <tr>
                  <th scope="col" className={TH}>Job</th>
                  <th scope="col" className={TH}>Status</th>
                  <th scope="col" className={TH}>Last run</th>
                  <th scope="col" className={TH}>Last success</th>
                  <th scope="col" className={TH}>Error</th>
                </tr>
              </thead>
              <tbody>
                {JOBS.map((def) => {
                  const job = jobs[def.key];
                  const status = describeJob(job, def.checkStale, now);
                  return (
                    <tr key={def.key} className={TR}>
                      <th scope="row" className={`${TD} text-left font-medium`}>
                        {def.label}
                        <span className="block text-xs font-normal text-muted-foreground">{def.help}</span>
                      </th>
                      <td className={TD}>
                        <StatusPill tone={status.tone} label={status.label} />
                      </td>
                      <td className={`${TD} whitespace-nowrap`}>
                        {job?.finishedAt ? formatWhen(job.finishedAt) : "Never run"}
                      </td>
                      <td className={`${TD} whitespace-nowrap`}>
                        {job?.lastSuccessAt ? formatWhen(job.lastSuccessAt) : "Never"}
                      </td>
                      <td className={`${TD} break-words`}>{job?.error ? job.error : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TableWrap>
        </section>
      ) : null}

      {config ? (
        <section aria-label="Configuration checklist" className="grid gap-3">
          <div className="grid gap-1">
            <h2 className="text-lg font-semibold tracking-tight">Configuration checklist</h2>
            <p className="max-w-3xl text-sm text-muted-foreground">
              Shows whether each required setting has been added to the server. Only yes or no is shown, never
              the secret itself. If something says &quot;Missing&quot;, add it in your hosting settings and
              redeploy.
            </p>
          </div>
          <Card className="px-0 py-0">
            <ul className="divide-y">
              {Object.entries(config).map(([key, present]) => (
                <li key={key} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
                  <code className="break-all text-xs">{key}</code>
                  <StatusPill tone={present ? "ok" : "danger"} label={present ? "Set" : "Missing"} />
                </li>
              ))}
            </ul>
          </Card>
        </section>
      ) : null}
    </div>
  );
}
