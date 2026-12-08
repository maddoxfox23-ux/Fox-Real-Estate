import { formatCents } from "@/lib/format";
import type { CategoryAmount } from "@/lib/validations/report";

export function CategoryBars({ items, caption }: { items: CategoryAmount[]; caption: string }) {
  if (items.length === 0) {
    return <p className="text-sm text-muted-foreground">No expenses in this period.</p>;
  }
  const max = Math.max(...items.map((i) => i.amountCents), 1);
  return (
    <div className="overflow-x-auto rounded-xl border bg-card shadow-sm">
      <table className="w-full text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead className="bg-muted/50 text-left text-muted-foreground">
          <tr>
            <th scope="col" className="px-4 py-2.5 font-medium">Category</th>
            <th scope="col" className="hidden w-1/3 px-4 py-2.5 font-medium sm:table-cell">
              <span className="sr-only">Share of largest category</span>
            </th>
            <th scope="col" className="px-4 py-2.5 text-right font-medium">Count</th>
            <th scope="col" className="px-4 py-2.5 text-right font-medium">Amount</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => {
            const pct = Math.max(0, Math.min(100, Math.round((item.amountCents / max) * 100)));
            return (
              <tr key={item.categoryId} className="border-t even:bg-muted/30 hover:bg-accent/60">
                <th scope="row" className="px-4 py-2.5 text-left font-normal">
                  {item.categoryName}
                </th>
                <td className="hidden px-4 py-2.5 sm:table-cell">
                  <div aria-hidden="true" className="h-2 w-full rounded-full bg-muted">
                    <div className="h-2 rounded-full bg-primary" style={{ width: `${pct}%` }} />
                  </div>
                </td>
                <td className="px-4 py-2.5 text-right tabular-nums">{item.count}</td>
                <td className="px-4 py-2.5 text-right font-medium tabular-nums">
                  {formatCents(item.amountCents)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
