import Link from "next/link";
import { getBillingOverview } from "@/actions/billing";
import { listExpenseCategories } from "@/actions/expense-categories";
import { listExpenses } from "@/actions/expenses";
import { listProperties } from "@/actions/properties";
import { ExpenseFilters } from "@/components/expenses/expense-filters";
import { applyView, HeaderCells, RowCells, type Column } from "@/components/views/list-columns";
import { loadListView } from "@/components/views/load-list-view";
import { ViewSwitcher } from "@/components/views/view-switcher";
import { buttonVariants } from "@/components/ui/button";
import {
  EmptyState,
  ROW_LINK,
  TABLE,
  TD_ACTIONS,
  TD_NUM,
  TFOOT,
  TH,
  THEAD,
  TR,
  TableWrap,
} from "@/components/layout/data-table";
import { PageHeader } from "@/components/layout/page-header";
import { ErrorCard } from "@/components/ui/error-card";
import { formatCents, formatDate } from "@/lib/format";
import { planHasFeature } from "@/lib/validations/billing";
import { parseExpenseFilters, type ExpenseListItem } from "@/lib/validations/expense";

type SearchParams = {
  property?: string | string[];
  category?: string | string[];
  from?: string | string[];
  to?: string | string[];
  view?: string | string[];
};

const COLUMNS: Record<string, Column<ExpenseListItem>> = {
  date: { nowrap: true, render: (e) => formatDate(e.expense_date), sort: (e) => e.expense_date },
  vendor: { render: (e) => e.vendor ?? "—", sort: (e) => e.vendor },
  category: { render: (e) => e.category.name, sort: (e) => e.category.name },
  property: {
    render: (e) => (e.property ? e.property.name : "Portfolio-wide"),
    sort: (e) => (e.property ? e.property.name : "Portfolio-wide"),
  },
  amount: { numeric: true, render: (e) => formatCents(e.amount_cents), sort: (e) => e.amount_cents },
  receipt: {
    render: (e) =>
      e.receiptFileName ? (
        <a
          href={`/api/expenses/${e.id}/receipt`}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Receipt ${e.receiptFileName} (opens in a new tab)`}
          className={ROW_LINK}
        >
          Receipt
        </a>
      ) : (
        <span className="text-muted-foreground">None</span>
      ),
  },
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

  const [expenses, properties, categories, saved, billing] = await Promise.all([
    listExpenses({
      property: filters.property,
      category: filters.category,
      from: filters.from ?? undefined,
      to: filters.to ?? undefined,
    }),
    listProperties(),
    listExpenseCategories({ includeArchived: true }),
    loadListView("expenses", raw.view),
    getBillingOverview(),
  ]);
  const canExport = billing.ok && planHasFeature(billing.data.plan, "reports");

  const exportParams = new URLSearchParams();
  if (filters.property !== "all") exportParams.set("property", filters.property);
  if (filters.category !== "all") exportParams.set("category", filters.category);
  if (filters.from) exportParams.set("from", filters.from);
  if (filters.to) exportParams.set("to", filters.to);
  const exportQuery = exportParams.toString();
  const exportHref = exportQuery ? `/api/reports/expenses?${exportQuery}` : "/api/reports/expenses";
  const filtered = exportQuery !== "";

  const { columns, rows } = applyView("expenses", COLUMNS, saved, expenses.ok ? expenses.data : []);
  const total = rows.reduce((sum, e) => sum + e.amount_cents, 0);
  const countLabel = `${rows.length} expense${rows.length === 1 ? "" : "s"}, total`;
  // The total sits under Amount. If Amount is hidden or first, it joins the label instead.
  const amountAt = columns.findIndex((c) => c.key === "amount");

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
            {canExport ? (
              <a href={exportHref} className={buttonVariants({ variant: "outline" })}>
                Export CSV
              </a>
            ) : null}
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
          viewParam={first(raw.view)}
        />
      ) : (
        <ErrorCard
          title="We couldn't load the filters"
          message={!properties.ok ? properties.error : !categories.ok ? categories.error : ""}
        />
      )}

      <ViewSwitcher path="/expenses" keep={Object.fromEntries(exportParams)} saved={saved} />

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
                <HeaderCells columns={columns} />
                <th scope="col" className={TH}>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((expense) => (
                <tr key={expense.id} className={TR}>
                  <RowCells columns={columns} row={expense} />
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
                {amountAt > 0 ? (
                  <>
                    <th scope="row" colSpan={amountAt} className="px-4 py-2.5 text-left">
                      {countLabel}
                    </th>
                    <td className={TD_NUM}>{formatCents(total)}</td>
                    <td colSpan={columns.length - amountAt} />
                  </>
                ) : (
                  <th scope="row" colSpan={columns.length + 1} className="px-4 py-2.5 text-left">
                    {countLabel} {formatCents(total)}
                  </th>
                )}
              </tr>
            </tfoot>
          </table>
        </TableWrap>
      )}
    </div>
  );
}
