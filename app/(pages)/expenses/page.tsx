import Link from "next/link";
import { listExpenseCategories } from "@/actions/expense-categories";
import { listExpenses } from "@/actions/expenses";
import { listProperties } from "@/actions/properties";
import { ExpenseFilters } from "@/components/expenses/expense-filters";
import { buttonVariants } from "@/components/ui/button";
import {
  EmptyState,
  ROW_LINK,
  TABLE,
  TD,
  TD_ACTIONS,
  TD_NUM,
  TFOOT,
  TH,
  THEAD,
  TH_NUM,
  TR,
  TableWrap,
} from "@/components/layout/data-table";
import { PageHeader } from "@/components/layout/page-header";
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
      <PageHeader
        title="Expenses"
        description="Repairs, utilities, taxes and other costs, with receipts."
        actions={
          <>
            <Link href="/expenses/categories" className={buttonVariants({ variant: "outline" })}>
              Manage categories
            </Link>
            <a href={exportHref} className={buttonVariants({ variant: "outline" })}>
              Export CSV
            </a>
            <Link href="/expenses/new" className={buttonVariants()}>
              Add expense
            </Link>
          </>
        }
      />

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
        <EmptyState
          title={filtered ? "No expenses match these filters" : "No expenses yet"}
          description={
            filtered
              ? "Try clearing the filters or widening the date range."
              : "Record repairs, utilities, taxes and other costs to see profit and loss."
          }
          actionHref="/expenses/new"
          actionLabel="Add an expense"
        />
      ) : (
        <TableWrap>
          <table className={`${TABLE} min-w-[760px]`}>
            <caption className="sr-only">Expenses</caption>
            <thead className={THEAD}>
              <tr>
                <th scope="col" className={TH}>Date</th>
                <th scope="col" className={TH}>Vendor</th>
                <th scope="col" className={TH}>Category</th>
                <th scope="col" className={TH}>Property</th>
                <th scope="col" className={TH_NUM}>Amount</th>
                <th scope="col" className={TH}>Receipt</th>
                <th scope="col" className={TH}>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {expenses.data.map((expense) => (
                <tr key={expense.id} className={TR}>
                  <td className={`${TD} whitespace-nowrap`}>{formatDate(expense.expense_date)}</td>
                  <td className={TD}>{expense.vendor ?? "—"}</td>
                  <td className={TD}>{expense.category.name}</td>
                  <td className={TD}>
                    {expense.property ? expense.property.name : "Portfolio-wide"}
                  </td>
                  <td className={TD_NUM}>{formatCents(expense.amount_cents)}</td>
                  <td className={TD}>
                    {expense.receiptFileName ? (
                      <a
                        href={`/api/expenses/${expense.id}/receipt`}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Receipt ${expense.receiptFileName} (opens in a new tab)`}
                        className={ROW_LINK}
                      >
                        Receipt
                      </a>
                    ) : (
                      <span className="text-muted-foreground">None</span>
                    )}
                  </td>
                  <td className={TD_ACTIONS}>
                    <Link
                      href={`/expenses/${expense.id}/edit`}
                      aria-label={`Edit expense ${expense.vendor ?? expense.category.name} on ${formatDate(expense.expense_date)}`}
                      className={buttonVariants({ variant: "outline", size: "sm" })}
                    >
                      Edit
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className={TFOOT}>
              <tr>
                <th scope="row" colSpan={4} className="px-4 py-2.5 text-left">
                  {expenses.data.length} expense{expenses.data.length === 1 ? "" : "s"}, total
                </th>
                <td className={TD_NUM}>
                  {formatCents(expenses.data.reduce((sum, e) => sum + e.amount_cents, 0))}
                </td>
                <td colSpan={2} />
              </tr>
            </tfoot>
          </table>
        </TableWrap>
      )}
    </div>
  );
}
