import { notFound } from "next/navigation";
import { getCurrentAccount } from "@/actions/accounts";
import { createExpenseCategory, listExpenseCategories } from "@/actions/expense-categories";
import { deleteExpense, getExpense, removeReceipt, updateExpense, uploadReceipt } from "@/actions/expenses";
import { listProperties } from "@/actions/properties";
import { DeleteExpenseButton } from "@/components/expenses/delete-expense-button";
import { ExpenseForm } from "@/components/expenses/expense-form";
import { loadCustomFields } from "@/components/custom-fields/load-custom-fields";
import { PageHeader } from "@/components/layout/page-header";
import { ReceiptSection } from "@/components/expenses/receipt-section";
import { ErrorCard } from "@/components/ui/error-card";
import { formatCents, formatDate } from "@/lib/format";

export default async function EditExpensePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [expenseResult, properties, categories, account, customFields] = await Promise.all([
    getExpense(id),
    listProperties(),
    listExpenseCategories({ includeArchived: true }),
    getCurrentAccount(),
    loadCustomFields("expenses"),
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
    <div className="grid gap-6">
      <PageHeader
        title="Edit expense"
        description={
          expense.edited_at
            ? `Last edited ${formatDate(expense.edited_at.slice(0, 10))}`
            : "Change the details, receipt or delete this expense."
        }
      />

      <ExpenseForm
        action={updateExpense.bind(null, expense.id)}
        createCategoryAction={createExpenseCategory}
        expense={expense}
        customFields={customFields}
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
        <section
          aria-label="Delete expense"
          className="grid max-w-2xl gap-3 rounded-xl border border-destructive/30 bg-card p-4 shadow-sm sm:p-5"
        >
          <div className="grid gap-1">
            <h2 className="text-base font-semibold tracking-tight">Delete expense</h2>
            <p className="text-sm text-muted-foreground">
              This removes the expense and its receipt. You will be asked to confirm.
            </p>
          </div>
          <div>
            <DeleteExpenseButton id={expense.id} label={label} action={deleteExpense} />
          </div>
        </section>
      ) : null}
    </div>
  );
}
