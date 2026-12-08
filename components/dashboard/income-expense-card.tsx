import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatCents, formatMonth } from "@/lib/format";
import type { IncomeExpenseSummary } from "@/lib/validations/report";

type Figures = { incomeCents: number; expenseCents: number; netCents: number };

function netWord(netCents: number): string {
  return netCents > 0 ? "Profit" : netCents < 0 ? "Loss" : "Break-even";
}

function PeriodRow({ label, figures }: { label: string; figures: Figures }) {
  const max = Math.max(figures.incomeCents, figures.expenseCents, 1);
  const incomePct = Math.round((figures.incomeCents / max) * 100);
  const expensePct = Math.round((figures.expenseCents / max) * 100);
  return (
    <div className="grid gap-2">
      <h3 className="text-sm font-medium">{label}</h3>
      <dl className="grid gap-1 text-sm sm:grid-cols-3">
        <div>
          <dt className="text-muted-foreground">Income</dt>
          <dd className="font-medium tabular-nums">{formatCents(figures.incomeCents)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Expenses</dt>
          <dd className="font-medium tabular-nums">{formatCents(figures.expenseCents)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Net ({netWord(figures.netCents)})</dt>
          <dd className="font-medium tabular-nums">{formatCents(figures.netCents)}</dd>
        </div>
      </dl>
      <div aria-hidden="true" className="grid gap-1">
        <div className="h-2 rounded bg-muted">
          <div className="h-2 rounded bg-primary" style={{ width: `${incomePct}%` }} />
        </div>
        <div className="h-2 rounded bg-muted">
          <div className="h-2 rounded bg-muted-foreground" style={{ width: `${expensePct}%` }} />
        </div>
      </div>
    </div>
  );
}

export function IncomeExpenseCard({ summary }: { summary: IncomeExpenseSummary }) {
  return (
    <section aria-label="Income vs expenses">
      <Card>
        <CardHeader>
          <CardTitle>Income vs expenses</CardTitle>
          <CardDescription>Cash basis, including portfolio-wide expenses.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-6">
          <PeriodRow label={formatMonth(`${summary.month}-01`)} figures={summary.thisMonth} />
          <PeriodRow label={`Year to date, ${summary.year}`} figures={summary.yearToDate} />
          <div>
            <Link href="/reports" className={buttonVariants({ variant: "outline", size: "sm" })}>
              View reports
            </Link>
          </div>
        </CardContent>
      </Card>
    </section>
  );
}
