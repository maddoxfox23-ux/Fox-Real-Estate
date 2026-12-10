import type { Metadata } from "next";
import Link from "next/link";
import { getAdminOverview } from "@/actions/admin";
import { actionLabel, entityLabel, formatWhen } from "@/components/admin/admin-shared";
import { UpgradeCard } from "@/components/billing/upgrade-card";
import { StatCard } from "@/components/dashboard/stat-card";
import { EmptyState } from "@/components/layout/data-table";
import { PageHeader } from "@/components/layout/page-header";
import { buttonVariants } from "@/components/ui/button";
import { ErrorCard } from "@/components/ui/error-card";
import { requireAdmin } from "@/lib/auth/require-admin";
import { AUDIT_UPGRADE } from "@/lib/validations/billing";

export const metadata: Metadata = { title: "Overview" };

export default async function AdminOverviewPage() {
  await requireAdmin();
  const overview = await getAdminOverview();

  return (
    <div className="grid gap-6">
      <PageHeader
        title="Admin overview"
        description="Who can do what in this account, and what has changed lately."
      />

      {!overview.ok ? (
        <ErrorCard title="We couldn't load the overview" message={overview.error} />
      ) : (
        <>
          <section aria-label="Summary" className="grid gap-4 sm:grid-cols-3">
            <StatCard label="Members" value={overview.data.memberCount} helper="People with access" />
            <StatCard label="Roles" value={overview.data.roleCount} helper="Built-in and custom" />
            {overview.data.auditLocked ? null : (
              <StatCard
                label="Changes in the last 7 days"
                value={overview.data.auditEventsLast7Days}
                helper="Recorded in the audit log"
              />
            )}
          </section>

          {overview.data.auditLocked ? (
            <UpgradeCard title="Recent activity" message={AUDIT_UPGRADE} />
          ) : (
            <section aria-label="Recent activity" className="grid gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-semibold tracking-tight">Recent activity</h2>
                <Link href="/admin/audit" className={buttonVariants({ variant: "outline", size: "sm" })}>
                  View full audit log
                </Link>
              </div>
              {overview.data.recentAudit.length === 0 ? (
                <EmptyState
                  title="No activity yet"
                  description="Changes made in this account will show up here."
                />
              ) : (
                <ul className="grid overflow-hidden rounded-xl border bg-card shadow-sm">
                  {overview.data.recentAudit.map((row) => (
                    <li
                      key={row.id}
                      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t px-4 py-3 first:border-t-0 even:bg-muted/30"
                    >
                      <p className="text-sm">
                        <span className="font-medium">{row.actorLabel}</span>{" "}
                        {actionLabel(row.action).toLowerCase()} a {entityLabel(row.entity).toLowerCase()}
                      </p>
                      <p className="text-xs text-muted-foreground">{formatWhen(row.changedAt)}</p>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}
