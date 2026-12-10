import type { Metadata } from "next";
import Link from "next/link";
import { listTenants } from "@/actions/tenants";
import { applyView, HeaderCells, RowCells, type Column } from "@/components/views/list-columns";
import { loadListView } from "@/components/views/load-list-view";
import { ViewSwitcher } from "@/components/views/view-switcher";
import { EmptyState, TABLE, TD_ACTIONS, TH, THEAD, TR, TableWrap } from "@/components/layout/data-table";
import { PageHeader } from "@/components/layout/page-header";
import { buttonVariants } from "@/components/ui/button";
import { ErrorCard } from "@/components/ui/error-card";
import type { Tables } from "@/src/types/supabase";

export const metadata: Metadata = { title: "Tenants" };

const COLUMNS: Record<string, Column<Tables<"tenants">>> = {
  name: { rowHeader: "font-medium", render: (t) => t.full_name, sort: (t) => t.full_name },
  email: { render: (t) => t.email ?? "—", sort: (t) => t.email },
  phone: { render: (t) => t.phone ?? "—", sort: (t) => t.phone },
};

export default async function TenantsPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string | string[] }>;
}) {
  const { view } = await searchParams;
  const [result, saved] = await Promise.all([listTenants(), loadListView("tenants", view)]);
  const { columns, rows } = applyView("tenants", COLUMNS, saved, result.ok ? result.data : []);

  return (
    <div className="grid gap-6">
      <PageHeader
        title="Tenants"
        description="People renting your long-term properties."
        actions={
          <Link href="/tenants/new" className={buttonVariants()}>
            Add tenant
          </Link>
        }
      />

      <ViewSwitcher path="/tenants" saved={saved} />

      {!result.ok ? (
        <ErrorCard title="We couldn't load your tenants" message={result.error} />
      ) : result.data.length === 0 ? (
        <EmptyState
          title="No tenants yet"
          description="Add a tenant so you can attach them to a lease."
          actionHref="/tenants/new"
          actionLabel="Add your first tenant"
        />
      ) : (
        <TableWrap>
          <table className={TABLE}>
            <caption className="sr-only">Tenants</caption>
            <thead className={THEAD}>
              <tr>
                <HeaderCells columns={columns} />
                <th scope="col" className={TH}>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((tenant) => (
                <tr key={tenant.id} className={TR}>
                  <RowCells columns={columns} row={tenant} />
                  <td className={TD_ACTIONS}>
                    <Link
                      href={`/tenants/${tenant.id}/edit`}
                      className={buttonVariants({ variant: "outline", size: "sm" })}
                      aria-label={`Edit ${tenant.full_name}`}
                    >
                      Edit
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableWrap>
      )}
    </div>
  );
}
