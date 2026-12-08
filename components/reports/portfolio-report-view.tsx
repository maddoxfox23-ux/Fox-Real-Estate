import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { CategoryBars } from "@/components/reports/category-bars";
import { StatCard, TONE_TEXT, type Tone } from "@/components/dashboard/stat-card";
import { formatCents } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { PortfolioReport } from "@/lib/validations/report";

function netTone(netCents: number): Tone {
  return netCents > 0 ? "success" : netCents < 0 ? "danger" : "neutral";
}

export function PortfolioReportView({ report }: { report: PortfolioReport }) {
  const { totals, period } = report;
  const netLabel = totals.netCents > 0 ? "Profit" : totals.netCents < 0 ? "Loss" : "Break-even";
  const exportParams = new URLSearchParams({ period: period.value });
  const num = "px-4 py-2.5 text-right tabular-nums";
  const netNum = (cents: number) => cn(num, "font-medium", TONE_TEXT[netTone(cents)]);
  const row = "border-t even:bg-muted/30 hover:bg-accent/60";
  const head = "px-4 py-2.5 text-right font-medium";

  return (
    <div className="grid gap-8">
      <div className="flex justify-end">
        <a
          href={`/api/reports/portfolio?${exportParams.toString()}`}
          className={buttonVariants({ variant: "outline" })}
        >
          Export CSV
        </a>
      </div>

      <section aria-label="Totals" className="grid gap-4 sm:grid-cols-3">
        <StatCard
          label={`Income, ${period.label}`}
          value={formatCents(totals.incomeCents)}
          helper="Rent plus bookings"
        />
        <StatCard
          label={`Expenses, ${period.label}`}
          value={formatCents(totals.expenseCents)}
          helper="Including portfolio-wide expenses"
        />
        <StatCard
          label={`Net (${netLabel})`}
          value={formatCents(totals.netCents)}
          tone={netTone(totals.netCents)}
          helper="Income minus expenses"
        />
      </section>

      <section aria-label="By property" className="grid gap-3">
        <h2 className="text-lg font-semibold tracking-tight">By property</h2>
        {report.properties.length === 0 && report.portfolioWideExpenseCents === 0 ? (
          <p className="text-sm text-muted-foreground">
            No properties yet.{" "}
            <Link href="/properties/new" className="underline underline-offset-4">
              Add a property
            </Link>
          </p>
        ) : (
          <div className="overflow-x-auto rounded-xl border bg-card shadow-sm">
            <table className="w-full min-w-[640px] text-sm">
              <caption className="sr-only">Income and expenses by property, {period.label}</caption>
              <thead className="bg-muted/50 text-left text-muted-foreground">
                <tr>
                  <th scope="col" className="px-4 py-2.5 font-medium">Property</th>
                  <th scope="col" className={head}>Rent</th>
                  <th scope="col" className={head}>Bookings</th>
                  <th scope="col" className={head}>Income</th>
                  <th scope="col" className={head}>Expenses</th>
                  <th scope="col" className={head}>Net</th>
                </tr>
              </thead>
              <tbody>
                {report.properties.map((r) => (
                  <tr key={r.propertyId} className={row}>
                    <th scope="row" className="px-4 py-2.5 text-left font-normal">
                      <Link
                        href={`/reports?${new URLSearchParams({ tab: "pnl", period: period.value, propertyId: r.propertyId }).toString()}`}
                        className="font-medium text-primary underline-offset-4 hover:underline"
                      >
                        {r.propertyName}
                      </Link>
                    </th>
                    <td className={num}>{formatCents(r.rentIncomeCents)}</td>
                    <td className={num}>{formatCents(r.bookingIncomeCents)}</td>
                    <td className={num}>{formatCents(r.incomeCents)}</td>
                    <td className={num}>{formatCents(r.expenseCents)}</td>
                    <td className={netNum(r.netCents)}>{formatCents(r.netCents)}</td>
                  </tr>
                ))}
                <tr className={row}>
                  <th scope="row" className="px-4 py-2.5 text-left font-normal">
                    Portfolio-wide expenses
                  </th>
                  <td className={num}>—</td>
                  <td className={num}>—</td>
                  <td className={num}>—</td>
                  <td className={num}>{formatCents(report.portfolioWideExpenseCents)}</td>
                  <td className={netNum(-report.portfolioWideExpenseCents)}>
                    {formatCents(-report.portfolioWideExpenseCents)}
                  </td>
                </tr>
              </tbody>
              <tfoot className="border-t-2 bg-muted/50 font-semibold">
                <tr>
                  <th scope="row" className="px-4 py-2.5 text-left">Total</th>
                  <td className={num}>{formatCents(totals.rentIncomeCents)}</td>
                  <td className={num}>{formatCents(totals.bookingIncomeCents)}</td>
                  <td className={num}>{formatCents(totals.incomeCents)}</td>
                  <td className={num}>{formatCents(totals.expenseCents)}</td>
                  <td className={cn(num, TONE_TEXT[netTone(totals.netCents)])}>
                    {formatCents(totals.netCents)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </section>

      <section aria-label="Expenses by category" className="grid gap-3">
        <h2 className="text-lg font-semibold tracking-tight">Expenses by category</h2>
        <CategoryBars
          items={report.expensesByCategory}
          caption={`All expenses by category, ${period.label}`}
        />
      </section>
    </div>
  );
}
