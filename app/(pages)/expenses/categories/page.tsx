import Link from "next/link";
import { getCurrentAccount } from "@/actions/accounts";
import {
  createExpenseCategory,
  deleteExpenseCategory,
  listExpenseCategories,
  setExpenseCategoryArchived,
} from "@/actions/expense-categories";
import { CategoryManager } from "@/components/expenses/category-manager";
import { PageHeader } from "@/components/layout/page-header";
import { buttonVariants } from "@/components/ui/button";
import { ErrorCard } from "@/components/ui/error-card";

export default async function ExpenseCategoriesPage() {
  const [categories, account] = await Promise.all([
    listExpenseCategories({ includeArchived: true }),
    getCurrentAccount(),
  ]);
  const isOwner = account.ok && account.data.role === "owner";

  return (
    <div className="grid gap-6">
      <PageHeader
        title="Expense categories"
        description="Standard categories plus any you add yourself."
        actions={
          <Link href="/expenses" className={buttonVariants({ variant: "outline" })}>
            Back to expenses
          </Link>
        }
      />
      {categories.ok ? (
        <CategoryManager
          categories={categories.data}
          isOwner={isOwner}
          createAction={createExpenseCategory}
          archiveAction={setExpenseCategoryArchived}
          deleteAction={deleteExpenseCategory}
        />
      ) : (
        <ErrorCard title="We couldn't load expense categories" message={categories.error} />
      )}
    </div>
  );
}
