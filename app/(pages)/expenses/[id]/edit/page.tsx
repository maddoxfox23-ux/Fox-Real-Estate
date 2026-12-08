import { notFound } from "next/navigation";
import { getCurrentAccount } from "@/actions/accounts";
import { createExpenseCategory, listExpenseCategories } from "@/actions/expense-categories";
import { deleteExpense, getExpense, removeReceipt, updateExpense, uploadReceipt } from "@/actions/expenses";
import { listProperties } from "@/actions/properties";
import { DeleteExpenseButton } from "@/components/expenses/delete-expense-button";
import { ExpenseForm } from "@/components/expenses/expense-form";
import { ReceiptSection } from "@/components/expenses/receipt-section";
import { ErrorCard } from "@/components/ui/error-card";
import { formatCents, formatDate } from "@/lib/format";

export default async function EditExpensePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [expenseResult, properties, categories, account] = await Promise.all([
    getExpense(id),
    listProperties(),
    listExpenseCategories({ includeArchived: true }),
    getCurrentAccount(),
  ]);

  if (!expenseResult.ok) notFound();
  const expense = expenseResult.data;

  if (!properties.ok) {
    return <ErrorCard title="We couldn't load your properties" message={properties.error} />;
  }
  if (!categories.ok) {
    return <ErrorCard title="We couldn't load expense categories" message={categories.error} />;
  }

  const isOwner = account.ok && account.data.role === "owner";
  const selectable = categories.data.filter((c) => !c.archived || c.id === expense.category_id);
  const label = `The ${formatCents(expense.amount_cents)} expense from ${formatDate(expense.expense_date)}`;

  return (
    <div className="mx-auto grid max-w-2xl gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Edit expense</h1>
        {expense.edited_at ? (
          <span className="text-sm text-muted-foreground">
            Edited {formatDate(expense.edited_at.slice(0, 10))}
          </span>
        ) : null}
      </div>

      <ExpenseForm
        action={updateExpense.bind(null, expense.id)}
        createCategoryAction={createExpenseCategory}
        expense={expense}
        properties={properties.data.map((p) => ({ id: p.id, name: p.name }))}
        categories={selectable}
      />

      <ReceiptSection
        expenseId={expense.id}
        receiptFileName={expense.receiptFileName}
        uploadAction={uploadReceipt}
        removeAction={removeReceipt}
      />

      {isOwner ? (
        <section aria-label="Delete expense" className="grid gap-2">
          <h2 className="text-lg font-semibold">Delete expense</h2>
          <div>
            <DeleteExpenseButton id={expense.id} label={label} action={deleteExpense} />
          </div>
        </section>
      ) : null}
    </div>
  );
}
