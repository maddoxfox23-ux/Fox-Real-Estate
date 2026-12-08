import Link from "next/link";
import { listTenants } from "@/actions/tenants";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ErrorCard } from "@/components/ui/error-card";

export default async function TenantsPage() {
  const result = await listTenants();

  return (
    <div className="grid gap-6">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold tracking-tight">Tenants</h1>
        <Link href="/tenants/new" className={buttonVariants()}>
          Add tenant
        </Link>
      </div>

      {!result.ok ? (
        <ErrorCard title="We couldn't load your tenants" message={result.error} />
      ) : result.data.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>No tenants yet</CardTitle>
            <CardDescription>Add a tenant so you can attach them to a lease.</CardDescription>
          </CardHeader>
          <CardContent>
            <Link href="/tenants/new" className={buttonVariants({ variant: "outline" })}>
              Add your first tenant
            </Link>
          </CardContent>
        </Card>
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <caption className="sr-only">Tenants</caption>
            <thead className="bg-muted/50 text-left">
              <tr>
                <th scope="col" className="px-4 py-2 font-medium">Name</th>
                <th scope="col" className="px-4 py-2 font-medium">Email</th>
                <th scope="col" className="px-4 py-2 font-medium">Phone</th>
                <th scope="col" className="px-4 py-2 font-medium">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {result.data.map((tenant) => (
                <tr key={tenant.id} className="border-t">
                  <td className="px-4 py-2 font-medium">{tenant.full_name}</td>
                  <td className="px-4 py-2">{tenant.email ?? "—"}</td>
                  <td className="px-4 py-2">{tenant.phone ?? "—"}</td>
                  <td className="px-4 py-2 text-right">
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
        </div>
      )}
    </div>
  );
}
