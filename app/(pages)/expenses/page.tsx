import Link from "next/link";
import { listExpenseCategories } from "@/actions/expense-categories";
import { listExpenses } from "@/actions/expenses";
import { listProperties } from "@/actions/properties";
import { ExpenseFilters } from "@/components/expenses/expense-filters";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ErrorCard } from "@/components/ui/error-card";
import { formatCents, formatDate } from "@/lib/format";
import { parseExpenseFilters } from "@/lib/validations/expense";

type SearchParams = {
  property?: string | string[];
  category?: string | string[];
  from?: string | string[];
  to?: string | string[];
};

function first(value: string | string[] | undefined): string | undefined {
  return typeof value === "string" ? value : undefined;
}

export default async function ExpensesPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const raw = await searchParams;
  const filters = parseExpenseFilters({
    property: first(raw.property),
    category: first(raw.category),
    from: first(raw.from),
    to: first(raw.to),
  });

  const [expenses, properties, categories] = await Promise.all([
    listExpenses({
      property: filters.property,
      category: filters.category,
      from: filters.from ?? undefined,
      to: filters.to ?? undefined,
    }),
    listProperties(),
    listExpenseCategories({ includeArchived: true }),
  ]);

  const exportParams = new URLSearchParams();
  if (filters.property !== "all") exportParams.set("property", filters.property);
  if (filters.category !== "all") exportParams.set("category", filters.category);
  if (filters.from) exportParams.set("from", filters.from);
  if (filters.to) exportParams.set("to", filters.to);
  const exportQuery = exportParams.toString();
  const exportHref = exportQuery ? `/api/reports/expenses?${exportQuery}` : "/api/reports/expenses";
  const filtered = exportQuery !== "";

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold tracking-tight">Expenses</h1>
        <div className="flex flex-wrap gap-2">
          <Link href="/expenses/categories" className={buttonVariants({ variant: "outline" })}>
            Manage categories
          </Link>
          <a href={exportHref} className={buttonVariants({ variant: "outline" })}>
            Export CSV
          </a>
          <Link href="/expenses/new" className={buttonVariants()}>
            Add expense
          </Link>
        </div>
      </div>

      {properties.ok && categories.ok ? (
        <ExpenseFilters
          properties={properties.data.map((p) => ({ id: p.id, name: p.name }))}
          categories={categories.data.map((c) => ({
            id: c.id,
            name: c.archived ? `${c.name} (archived)` : c.name,
          }))}
          values={filters}
        />
      ) : (
        <ErrorCard
          title="We couldn't load the filters"
          message={!properties.ok ? properties.error : !categories.ok ? categories.error : ""}
        />
      )}

      {!expenses.ok ? (
        <ErrorCard title="We couldn't load your expenses" message={expenses.error} />
      ) : expenses.data.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>{filtered ? "No expenses match these filters" : "No expenses yet"}</CardTitle>
            <CardDescription>
              {filtered
                ? "Try clearing the filters or widening the date range."
                : "Record repairs, utilities, taxes and other costs to see profit and loss."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Link href="/expenses/new" className={buttonVariants({ variant: "outline" })}>
              Add an expense
            </Link>
          </CardContent>
        </Card>
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <caption className="sr-only">Expenses</caption>
            <thead className="bg-muted/50 text-left">
              <tr>
                <th scope="col" className="px-4 py-2 font-medium">Date</th>
                <th scope="col" className="px-4 py-2 font-medium">Vendor</th>
                <th scope="col" className="px-4 py-2 font-medium">Category</th>
                <th scope="col" className="px-4 py-2 font-medium">Property</th>
                <th scope="col" className="px-4 py-2 text-right font-medium">Amount</th>
                <th scope="col" className="px-4 py-2 font-medium">Receipt</th>
                <th scope="col" className="px-4 py-2 font-medium">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {expenses.data.map((expense) => (
                <tr key={expense.id} className="border-t">
                  <td className="px-4 py-2">{formatDate(expense.expense_date)}</td>
                  <td className="px-4 py-2">{expense.vendor ?? "—"}</td>
                  <td className="px-4 py-2">{expense.category.name}</td>
                  <td className="px-4 py-2">
                    {expense.property ? expense.property.name : "Portfolio-wide"}
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums">
                    {formatCents(expense.amount_cents)}
                  </td>
                  <td className="px-4 py-2">
                    {expense.receiptFileName ? (
                      <a
                        href={`/api/expenses/${expense.id}/receipt`}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Receipt ${expense.receiptFileName} (opens in a new tab)`}
                        className="underline underline-offset-4"
                      >
                        Receipt
                      </a>
                    ) : (
                      <span className="text-muted-foreground">None</span>
                    )}
                  </td>
                  <td className="px-4 py-2">
                    <Link
                      href={`/expenses/${expense.id}/edit`}
                      aria-label={`Edit expense ${expense.vendor ?? expense.category.name} on ${formatDate(expense.expense_date)}`}
                      className="underline underline-offset-4"
                    >
                      Edit
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t bg-muted/30 font-medium">
              <tr>
                <th scope="row" colSpan={4} className="px-4 py-2 text-left">
                  {expenses.data.length} expense{expenses.data.length === 1 ? "" : "s"}, total
                </th>
                <td className="px-4 py-2 text-right tabular-nums">
                  {formatCents(expenses.data.reduce((sum, e) => sum + e.amount_cents, 0))}
                </td>
                <td colSpan={2} />
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}
