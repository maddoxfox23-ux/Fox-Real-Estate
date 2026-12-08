import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { CategoryBars } from "@/components/reports/category-bars";
import { formatCents } from "@/lib/format";
import type { PortfolioReport } from "@/lib/validations/report";

export function PortfolioReportView({ report }: { report: PortfolioReport }) {
  const { totals, period } = report;
  const netLabel = totals.netCents > 0 ? "Profit" : totals.netCents < 0 ? "Loss" : "Break-even";
  const exportParams = new URLSearchParams({ period: period.value });
  const num = "px-4 py-2 text-right tabular-nums";

  return (
    <div className="grid gap-6">
      <div className="flex justify-end">
        <a
          href={`/api/reports/portfolio?${exportParams.toString()}`}
          className={buttonVariants({ variant: "outline" })}
        >
          Export CSV
        </a>
      </div>

      <section aria-label="Totals" className="grid gap-4 sm:grid-cols-3">
        <Card size="sm">
          <CardHeader>
            <CardDescription>Income, {period.label}</CardDescription>
            <CardTitle className="text-2xl">{formatCents(totals.incomeCents)}</CardTitle>
          </CardHeader>
        </Card>
        <Card size="sm">
          <CardHeader>
            <CardDescription>Expenses, {period.label}</CardDescription>
            <CardTitle className="text-2xl">{formatCents(totals.expenseCents)}</CardTitle>
          </CardHeader>
        </Card>
        <Card size="sm">
          <CardHeader>
            <CardDescription>Net ({netLabel})</CardDescription>
            <CardTitle className="text-2xl">{formatCents(totals.netCents)}</CardTitle>
          </CardHeader>
        </Card>
      </section>

      <section aria-label="By property" className="grid gap-2">
        <h2 className="text-lg font-semibold">By property</h2>
        {report.properties.length === 0 && report.portfolioWideExpenseCents === 0 ? (
          <p className="text-sm text-muted-foreground">
            No properties yet.{" "}
            <Link href="/properties/new" className="underline underline-offset-4">
              Add a property
            </Link>
          </p>
        ) : (
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-sm">
              <caption className="sr-only">Income and expenses by property, {period.label}</caption>
              <thead className="bg-muted/50 text-left">
                <tr>
                  <th scope="col" className="px-4 py-2 font-medium">Property</th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">Rent</th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">Bookings</th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">Income</th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">Expenses</th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">Net</th>
                </tr>
              </thead>
              <tbody>
                {report.properties.map((row) => (
                  <tr key={row.propertyId} className="border-t">
                    <th scope="row" className="px-4 py-2 text-left font-normal">
                      <Link
                        href={`/reports?${new URLSearchParams({ tab: "pnl", period: period.value, propertyId: row.propertyId }).toString()}`}
                        className="underline-offset-4 hover:underline"
                      >
                        {row.propertyName}
                      </Link>
                    </th>
                    <td className={num}>{formatCents(row.rentIncomeCents)}</td>
                    <td className={num}>{formatCents(row.bookingIncomeCents)}</td>
                    <td className={num}>{formatCents(row.incomeCents)}</td>
                    <td className={num}>{formatCents(row.expenseCents)}</td>
                    <td className={num}>{formatCents(row.netCents)}</td>
                  </tr>
                ))}
                <tr className="border-t">
                  <th scope="row" className="px-4 py-2 text-left font-normal">
                    Portfolio-wide expenses
                  </th>
                  <td className={num}>—</td>
                  <td className={num}>—</td>
                  <td className={num}>—</td>
                  <td className={num}>{formatCents(report.portfolioWideExpenseCents)}</td>
                  <td className={num}>{formatCents(-report.portfolioWideExpenseCents)}</td>
                </tr>
              </tbody>
              <tfoot className="border-t bg-muted/30 font-medium">
                <tr>
                  <th scope="row" className="px-4 py-2 text-left">Total</th>
                  <td className={num}>{formatCents(totals.rentIncomeCents)}</td>
                  <td className={num}>{formatCents(totals.bookingIncomeCents)}</td>
                  <td className={num}>{formatCents(totals.incomeCents)}</td>
                  <td className={num}>{formatCents(totals.expenseCents)}</td>
                  <td className={num}>{formatCents(totals.netCents)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </section>

      <section aria-label="Expenses by category" className="grid gap-2">
        <h2 className="text-lg font-semibold">Expenses by category</h2>
        <CategoryBars
          items={report.expensesByCategory}
          caption={`All expenses by category, ${period.label}`}
        />
      </section>
    </div>
  );
}
