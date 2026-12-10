import { createExpenseCategory, listExpenseCategories } from "@/actions/expense-categories";
import { createExpense, uploadReceipt } from "@/actions/expenses";
import { listProperties } from "@/actions/properties";
import { loadCustomFields } from "@/components/custom-fields/load-custom-fields";
import { PageHeader } from "@/components/layout/page-header";
import { ExpenseForm } from "@/components/expenses/expense-form";
import { ErrorCard } from "@/components/ui/error-card";

const UUID_SHAPE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

export default async function NewExpensePage({
  searchParams,
}: {
  searchParams: Promise<{ propertyId?: string | string[] }>;
}) {
  const { propertyId } = await searchParams;
  const [properties, categories, customFields] = await Promise.all([
    listProperties(),
    listExpenseCategories(),
    loadCustomFields("expenses"),
  ]);

  if (!properties.ok) {
    return <ErrorCard title="We couldn't load your properties" message={properties.error} />;
  }
  if (!categories.ok) {
    return <ErrorCard title="We couldn't load expense categories" message={categories.error} />;
  }

  const safePropertyId =
    typeof propertyId === "string" && UUID_SHAPE.test(propertyId) ? propertyId : undefined;

  return (
    <div className="grid gap-6">
      <PageHeader
        title="Add expense"
        description="Record a cost and, if you have one, attach the receipt."
      />
      <ExpenseForm
        action={createExpense}
        customFields={customFields}
        createCategoryAction={createExpenseCategory}
        uploadAction={uploadReceipt}
        properties={properties.data.map((p) => ({ id: p.id, name: p.name }))}
        categories={categories.data}
        defaultPropertyId={safePropertyId}
      />
    </div>
  );
}
