import Link from "next/link";
import { ensureAccount } from "@/actions/accounts";
import { getPortfolioSummary, listProperties } from "@/actions/properties";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PortfolioSummary } from "@/components/dashboard/portfolio-summary";
import { EmptyState } from "@/components/dashboard/empty-state";
import { PropertyCard } from "@/components/properties/property-card";

function ErrorCard({ message }: { message: string }) {
  return (
    <Card role="alert">
      <CardHeader>
        <CardTitle>We couldn&apos;t load your portfolio</CardTitle>
        <CardDescription>{message}</CardDescription>
      </CardHeader>
      <CardContent className="text-sm text-muted-foreground">
        Please refresh the page. If the problem continues, try signing out and back in.
      </CardContent>
    </Card>
  );
}

export default async function DashboardPage() {
  const account = await ensureAccount();
  if (!account.ok) {
    return <ErrorCard message={account.error} />;
  }

  const [summary, properties] = await Promise.all([getPortfolioSummary(), listProperties()]);

  return (
    <div className="grid gap-6">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
        <Link href="/properties/new" className={buttonVariants()}>
          Add property
        </Link>
      </div>

      {summary.ok ? <PortfolioSummary summary={summary.data} /> : <ErrorCard message={summary.error} />}

      {properties.ok ? (
        properties.data.length === 0 ? (
          <EmptyState />
        ) : (
          <section aria-label="Properties" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {properties.data.map((property) => (
              <PropertyCard key={property.id} property={property} />
            ))}
          </section>
        )
      ) : (
        <ErrorCard message={properties.error} />
      )}
    </div>
  );
}
