import type { Metadata } from "next";
import Link from "next/link";
import { listTenants } from "@/actions/tenants";
import { EmptyState, TABLE, TD, TD_ACTIONS, TH, THEAD, TR, TableWrap } from "@/components/layout/data-table";
import { PageHeader } from "@/components/layout/page-header";
import { buttonVariants } from "@/components/ui/button";
import { ErrorCard } from "@/components/ui/error-card";

export const metadata: Metadata = { title: "Tenants" };

export default async function TenantsPage() {
  const result = await listTenants();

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
                <th scope="col" className={TH}>Name</th>
                <th scope="col" className={TH}>Email</th>
                <th scope="col" className={TH}>Phone</th>
                <th scope="col" className={TH}>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {result.data.map((tenant) => (
                <tr key={tenant.id} className={TR}>
                  <th scope="row" className={`${TD} text-left font-medium`}>{tenant.full_name}</th>
                  <td className={TD}>{tenant.email ?? "—"}</td>
                  <td className={TD}>{tenant.phone ?? "—"}</td>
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
