"use client";

import { useRouter } from "next/navigation";
import { buttonVariants } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { CategoryBars } from "@/components/reports/category-bars";
import { TONE_TEXT } from "@/components/dashboard/stat-card";
import { formatCents } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { PropertyPnl } from "@/lib/validations/report";

type Props = {
  pnl: PropertyPnl;
  properties: Array<{ id: string; name: string }>;
};

export function PropertyPnlView({ pnl, properties }: Props) {
  const router = useRouter();
  const items = properties.map((p) => ({ value: p.id, label: p.name }));
  const exportParams = new URLSearchParams({
    propertyId: pnl.property.id,
    period: pnl.period.value,
  });
  const netLabel = pnl.netCents > 0 ? "Profit" : pnl.netCents < 0 ? "Loss" : "Break-even";

  const onPropertyChange = (value: string | null) => {
    if (!value || value === pnl.property.id) return;
    const params = new URLSearchParams({
      tab: "pnl",
      period: pnl.period.value,
      propertyId: value,
    });
    router.push(`/reports?${params.toString()}`);
  };

  return (
    <div className="grid gap-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <FormField id="pnl-property" label="Property" className="w-full max-w-xs">
          <Select items={items} value={pnl.property.id} onValueChange={onPropertyChange}>
            <SelectTrigger id="pnl-property" className="w-full">
              <SelectValue placeholder="Select a property" />
            </SelectTrigger>
            <SelectContent>
              {items.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>
        <a
          href={`/api/reports/pnl?${exportParams.toString()}`}
          className={buttonVariants({ variant: "outline" })}
        >
          Export CSV
        </a>
      </div>

      <section aria-label="Income" className="grid gap-3">
        <h2 className="text-lg font-semibold tracking-tight">Income</h2>
        <div className="overflow-x-auto rounded-xl border bg-card shadow-sm">
          <table className="w-full text-sm">
            <caption className="sr-only">
              Income for {pnl.property.name}, {pnl.period.label}
            </caption>
            <thead className="bg-muted/50 text-left text-muted-foreground">
              <tr>
                <th scope="col" className="px-4 py-2.5 font-medium">Source</th>
                <th scope="col" className="px-4 py-2.5 text-right font-medium">Amount</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-t even:bg-muted/30 hover:bg-accent/60">
                <th scope="row" className="px-4 py-2.5 text-left font-normal">Rent</th>
                <td className="px-4 py-2.5 text-right tabular-nums">
                  {formatCents(pnl.rentIncomeCents)}
                </td>
              </tr>
              <tr className="border-t even:bg-muted/30 hover:bg-accent/60">
                <th scope="row" className="px-4 py-2.5 text-left font-normal">Bookings</th>
                <td className="px-4 py-2.5 text-right tabular-nums">
                  {formatCents(pnl.bookingIncomeCents)}
                </td>
              </tr>
            </tbody>
            <tfoot className="border-t-2 bg-muted/50 font-semibold">
              <tr>
                <th scope="row" className="px-4 py-2.5 text-left">Total income</th>
                <td className="px-4 py-2.5 text-right tabular-nums">
                  {formatCents(pnl.incomeCents)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      <section aria-label="Expenses by category" className="grid gap-3">
        <h2 className="text-lg font-semibold tracking-tight">Expenses by category</h2>
        <CategoryBars
          items={pnl.expensesByCategory}
          caption={`Expenses by category for ${pnl.property.name}, ${pnl.period.label}`}
        />
        <p className="text-sm font-medium tabular-nums">Total expenses: {formatCents(pnl.expenseCents)}</p>
      </section>

      <section
        aria-label="Net result"
        className="grid gap-1 rounded-xl border bg-card p-4 shadow-sm"
      >
        <h2 className="text-sm text-muted-foreground">Net result, {pnl.period.label}</h2>
        <p
          className={cn(
            "text-2xl font-semibold tracking-tight tabular-nums",
            pnl.netCents > 0 ? TONE_TEXT.success : pnl.netCents < 0 ? TONE_TEXT.danger : "",
          )}
        >
          {netLabel}: {formatCents(pnl.netCents)}
        </p>
      </section>
    </div>
  );
}
