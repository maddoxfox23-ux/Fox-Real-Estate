import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { TONE_TEXT, type Tone } from "@/components/dashboard/stat-card";
import { formatCents, formatMonth } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { IncomeExpenseSummary } from "@/lib/validations/report";

type Figures = { incomeCents: number; expenseCents: number; netCents: number };

function netWord(netCents: number): string {
  return netCents > 0 ? "Profit" : netCents < 0 ? "Loss" : "Break-even";
}

function netTone(netCents: number): Tone {
  return netCents > 0 ? "success" : netCents < 0 ? "danger" : "neutral";
}

function BarRow({
  label,
  cents,
  pct,
  barClass,
}: {
  label: string;
  cents: number;
  pct: number;
  barClass: string;
}) {
  return (
    <div className="grid gap-1">
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <dt className="text-muted-foreground">{label}</dt>
        <dd className="font-medium tabular-nums">{formatCents(cents)}</dd>
      </div>
      <div aria-hidden="true" className="h-2.5 overflow-hidden rounded-full bg-muted">
        <div className={cn("h-full rounded-full", barClass)} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function PeriodRow({ label, figures }: { label: string; figures: Figures }) {
  const max = Math.max(figures.incomeCents, figures.expenseCents, 1);
  const incomePct = Math.round((figures.incomeCents / max) * 100);
  const expensePct = Math.round((figures.expenseCents / max) * 100);
  return (
    <div className="grid content-start gap-4">
      <h3 className="text-sm font-medium">{label}</h3>
      <dl className="grid gap-4">
        <div className="grid gap-0.5">
          <dt className="text-sm text-muted-foreground">Net ({netWord(figures.netCents)})</dt>
          <dd
            className={cn(
              "text-2xl font-semibold tracking-tight tabular-nums",
              TONE_TEXT[netTone(figures.netCents)],
            )}
          >
            {formatCents(figures.netCents)}
          </dd>
        </div>
        <BarRow label="Income" cents={figures.incomeCents} pct={incomePct} barClass="bg-success" />
        <BarRow label="Expenses" cents={figures.expenseCents} pct={expensePct} barClass="bg-destructive" />
      </dl>
    </div>
  );
}

export function IncomeExpenseCard({ summary }: { summary: IncomeExpenseSummary }) {
  return (
    <section aria-label="Income vs expenses" className="grid gap-3">
      <h2 className="text-lg font-semibold tracking-tight">Income &amp; expenses</h2>
      <Card>
        <CardHeader className="sm:grid-cols-[1fr_auto]">
          <div className="grid gap-1">
            <CardTitle>Income vs expenses</CardTitle>
            <CardDescription>Cash basis, including portfolio-wide expenses.</CardDescription>
          </div>
          <Link
            href="/reports"
            className={buttonVariants({ variant: "outline", size: "sm", className: "w-fit" })}
          >
            View reports
          </Link>
        </CardHeader>
        <CardContent className="grid gap-6 lg:grid-cols-2 lg:gap-10">
          <PeriodRow label={formatMonth(`${summary.month}-01`)} figures={summary.thisMonth} />
          <PeriodRow label={`Year to date, ${summary.year}`} figures={summary.yearToDate} />
        </CardContent>
      </Card>
    </section>
  );
}
