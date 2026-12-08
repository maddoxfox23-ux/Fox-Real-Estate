import Link from "next/link";
import { ensureAccount } from "@/actions/accounts";
import { getPortfolioSummary, listProperties } from "@/actions/properties";
import { getPropertyOccupancy, getRentSummary } from "@/actions/leases";
import { getBookingSummary } from "@/actions/bookings";
import { getIncomeExpenseSummary } from "@/actions/reports";
import { BookingsSummaryCard } from "@/components/dashboard/bookings-summary";
import { IncomeExpenseCard } from "@/components/dashboard/income-expense-card";
import { RentSummary } from "@/components/dashboard/rent-summary";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PortfolioSummary } from "@/components/dashboard/portfolio-summary";
import { EmptyState } from "@/components/dashboard/empty-state";
import { PageHeader } from "@/components/layout/page-header";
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

  const [summary, properties, rentSummary, occupancy, bookingSummary, incomeExpense] =
    await Promise.all([
      getPortfolioSummary(),
      listProperties(),
      getRentSummary(),
      getPropertyOccupancy(),
      getBookingSummary(),
      getIncomeExpenseSummary(),
    ]);

  return (
    <div className="grid gap-8">
      <PageHeader
        title="Dashboard"
        actions={
          <Link href="/properties/new" className={buttonVariants()}>
            Add property
          </Link>
        }
      />

      {summary.ok ? <PortfolioSummary summary={summary.data} /> : <ErrorCard message={summary.error} />}

      {rentSummary.ok ? <RentSummary summary={rentSummary.data} /> : <ErrorCard message={rentSummary.error} />}

      {bookingSummary.ok ? (
        <BookingsSummaryCard summary={bookingSummary.data} />
      ) : (
        <ErrorCard message={bookingSummary.error} />
      )}

      {incomeExpense.ok ? (
        <IncomeExpenseCard summary={incomeExpense.data} />
      ) : (
        <ErrorCard message={incomeExpense.error} />
      )}

      {properties.ok ? (
        properties.data.length === 0 ? (
          <EmptyState />
        ) : (
          <section aria-label="Properties" className="grid gap-3">
            <h2 className="text-lg font-semibold tracking-tight">Properties</h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {properties.data.map((property) => (
                <PropertyCard
                  key={property.id}
                  property={property}
                  occupancy={
                    occupancy.ok && occupancy.data[property.id]
                      ? {
                          tenantName: occupancy.data[property.id].tenantName,
                          leaseId: occupancy.data[property.id].leaseId,
                        }
                      : null
                  }
                />
              ))}
            </div>
          </section>
        )
      ) : (
        <ErrorCard message={properties.error} />
      )}
    </div>
  );
}
