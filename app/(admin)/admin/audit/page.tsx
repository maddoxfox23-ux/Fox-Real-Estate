import type { Metadata } from "next";
import Link from "next/link";
import { listAuditLog, listMembers } from "@/actions/admin";
import { AUDIT_ACTIONS } from "@/lib/validations/admin-types";
import { AuditFilters } from "@/components/admin/audit-filters";
import { AuditTable } from "@/components/admin/audit-table";
import { UpgradeCard } from "@/components/billing/upgrade-card";
import { EmptyState } from "@/components/layout/data-table";
import { PageHeader } from "@/components/layout/page-header";
import { buttonVariants } from "@/components/ui/button";
import { ErrorCard } from "@/components/ui/error-card";
import { requireAdmin } from "@/lib/auth/require-admin";
import { AUDIT_UPGRADE } from "@/lib/validations/billing";

export const metadata: Metadata = { title: "Audit log" };

const PAGE_SIZE = 25;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

type SearchParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string {
  return typeof value === "string" ? value : "";
}

function dateOrEmpty(value: string): string {
  return ISO_DATE.test(value) ? value : "";
}

export default async function AdminAuditPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  await requireAdmin();
  const raw = await searchParams;
  const values = {
    entity: first(raw.entity),
    action: first(raw.action),
    user: first(raw.user),
    from: dateOrEmpty(first(raw.from)),
    to: dateOrEmpty(first(raw.to)),
  };
  const parsedPage = Number.parseInt(first(raw.page), 10);
  const page = Number.isFinite(parsedPage) && parsedPage >= 1 ? parsedPage : 1;

  const [log, members] = await Promise.all([
    listAuditLog({
      entity: values.entity || undefined,
      action: AUDIT_ACTIONS.find((candidate) => candidate === values.action),
      actorUserId: values.user || undefined,
      dateFrom: values.from || undefined,
      dateTo: values.to || undefined,
      page,
      pageSize: PAGE_SIZE,
    }),
    listMembers(),
  ]);

  if (!log.ok && log.error === AUDIT_UPGRADE) {
    return (
      <div className="grid gap-6">
        <PageHeader title="Audit log" />
        <UpgradeCard
          title="See who changed what"
          message={`${log.error} It keeps a record of changes to your properties, leases, tenants and more.`}
        />
      </div>
    );
  }

  const filtered = Boolean(values.entity || values.action || values.user || values.from || values.to);

  const pageHref = (target: number): string => {
    const params = new URLSearchParams();
    if (values.entity) params.set("entity", values.entity);
    if (values.action) params.set("action", values.action);
    if (values.user) params.set("user", values.user);
    if (values.from) params.set("from", values.from);
    if (values.to) params.set("to", values.to);
    if (target > 1) params.set("page", String(target));
    const query = params.toString();
    return query ? `/admin/audit?${query}` : "/admin/audit";
  };

  const people = members.ok
    ? members.data.map((m) => ({ id: m.userId, name: m.fullName ?? m.email ?? "Unnamed member" }))
    : [];

  return (
    <div className="grid gap-6">
      <PageHeader
        title="Audit log"
        description="A permanent record of who changed what, and when. Entries can't be edited or removed."
      />

      <AuditFilters people={people} values={values} />

      {!log.ok ? (
        <ErrorCard title="We couldn't load the audit log" message={log.error} />
      ) : log.data.rows.length === 0 ? (
        <EmptyState
          title={filtered ? "No changes match these filters" : "No activity recorded yet"}
          description={
            filtered
              ? "Try clearing the filters or widening the date range."
              : "As people add and change things in this account, each change will be listed here."
          }
        />
      ) : (
        <>
          <AuditTable rows={log.data.rows} />
          <nav aria-label="Audit log pages" className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">
              Page {page} of {Math.max(1, Math.ceil(log.data.total / PAGE_SIZE))} · {log.data.total}{" "}
              {log.data.total === 1 ? "change" : "changes"}
            </p>
            <div className="flex gap-2">
              {page > 1 ? (
                <Link href={pageHref(page - 1)} className={buttonVariants({ variant: "outline", size: "sm" })}>
                  Previous
                </Link>
              ) : null}
              {page * PAGE_SIZE < log.data.total ? (
                <Link href={pageHref(page + 1)} className={buttonVariants({ variant: "outline", size: "sm" })}>
                  Next
                </Link>
              ) : null}
            </div>
          </nav>
        </>
      )}
    </div>
  );
}
