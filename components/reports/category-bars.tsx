import { formatCents } from "@/lib/format";
import type { CategoryAmount } from "@/lib/validations/report";

export function CategoryBars({ items, caption }: { items: CategoryAmount[]; caption: string }) {
  if (items.length === 0) {
    return <p className="text-sm text-muted-foreground">No expenses in this period.</p>;
  }
  const max = Math.max(...items.map((i) => i.amountCents), 1);
  return (
    <div className="overflow-x-auto rounded-lg border">
      <table className="w-full text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead className="bg-muted/50 text-left">
          <tr>
            <th scope="col" className="px-4 py-2 font-medium">Category</th>
            <th scope="col" className="w-1/3 px-4 py-2 font-medium">
              <span className="sr-only">Share of largest category</span>
            </th>
            <th scope="col" className="px-4 py-2 text-right font-medium">Count</th>
            <th scope="col" className="px-4 py-2 text-right font-medium">Amount</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => {
            const pct = Math.max(0, Math.min(100, Math.round((item.amountCents / max) * 100)));
            return (
              <tr key={item.categoryId} className="border-t">
                <th scope="row" className="px-4 py-2 text-left font-normal">
                  {item.categoryName}
                </th>
                <td className="px-4 py-2">
                  <div aria-hidden="true" className="h-2 w-full rounded bg-muted">
                    <div className="h-2 rounded bg-primary" style={{ width: `${pct}%` }} />
                  </div>
                </td>
                <td className="px-4 py-2 text-right tabular-nums">{item.count}</td>
                <td className="px-4 py-2 text-right tabular-nums">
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
