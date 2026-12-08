import Link from "next/link";
import { getCurrentAccount } from "@/actions/accounts";
import {
  createExpenseCategory,
  deleteExpenseCategory,
  listExpenseCategories,
  setExpenseCategoryArchived,
} from "@/actions/expense-categories";
import { CategoryManager } from "@/components/expenses/category-manager";
import { buttonVariants } from "@/components/ui/button";
import { ErrorCard } from "@/components/ui/error-card";

export default async function ExpenseCategoriesPage() {
  const [categories, account] = await Promise.all([
    listExpenseCategories({ includeArchived: true }),
    getCurrentAccount(),
  ]);
  const isOwner = account.ok && account.data.role === "owner";

  return (
    <div className="mx-auto grid max-w-2xl gap-6">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold tracking-tight">Expense categories</h1>
        <Link href="/expenses" className={buttonVariants({ variant: "outline" })}>
          Back to expenses
        </Link>
      </div>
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
