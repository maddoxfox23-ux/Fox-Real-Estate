import { auth } from "@clerk/nextjs/server";
import { listExpenses } from "@/actions/expenses";
import { hasPermission } from "@/lib/auth/permissions";
import { planGateError } from "@/lib/auth/plan";
import { moneyCell, toCsv, type CsvCell } from "@/lib/reports/csv";
import { getCurrentAccountCached } from "@/lib/supabase/current-account";
import { loadCustomFieldDefs, toCustomValues } from "@/lib/supabase/custom-fields";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { REPORTS_FORBIDDEN } from "@/lib/validations/admin-types";
import type { CustomFieldDef, CustomValue } from "@/lib/validations/custom-fields-types";
import { parseExpenseFilters } from "@/lib/validations/expense";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

function text(message: string, status: number): Response {
  return new Response(message, {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8", ...NO_STORE },
  });
}

/** Text goes through toCsv's formula guard; money matches the other money columns; choices show their label. */
function customCell(def: CustomFieldDef, value: CustomValue | undefined): CsvCell {
  if (value === undefined || value === null) return null;
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "number") return def.fieldType === "money_cents" ? moneyCell(value) : value;
  if (def.fieldType === "choice") {
    return def.options.find((option) => option.value === value)?.label ?? value;
  }
  return value;
}

export async function GET(request: Request): Promise<Response> {
  const { userId } = await auth();
  if (!userId) return text("Not signed in", 401);

  try {
    // reports.read is checked first and fails closed: if the account cannot be resolved, no data is returned.
    const account = await getCurrentAccountCached();
    if (!account.ok) {
      return account.error === "Not signed in"
        ? text(account.error, 401)
        : text(REPORTS_FORBIDDEN, 403);
    }
    if (!(await hasPermission(account.data.id, "reports", "read"))) {
      return text(REPORTS_FORBIDDEN, 403);
    }
    const gate = await planGateError(account.data.id, "reports");
    if (gate) return text(gate, 403);

    const params = new URL(request.url).searchParams;
    const input = {
      property: params.get("property") ?? undefined,
      category: params.get("category") ?? undefined,
      from: params.get("from") ?? undefined,
      to: params.get("to") ?? undefined,
    };
    const filters = parseExpenseFilters(input);

    const result = await listExpenses(input);
    if (!result.ok) return text(result.error, result.error === "Not signed in" ? 401 : 400);

    const defs = await loadCustomFieldDefs(
      await createSupabaseServerClient(),
      account.data.id,
      "expenses",
    );
    if (!defs) return text("Something went wrong. Please try again.", 500);
    const fields = defs.filter((def) => def.visible && !def.archived);

    const csv = toCsv(
      [
        "Date",
        "Property",
        "Category",
        "Vendor",
        "Amount (USD)",
        "Notes",
        "Receipt",
        ...fields.map((def) => def.label),
      ],
      result.data.map((expense) => {
        const values = toCustomValues(expense.custom_values);
        return [
          expense.expense_date,
          expense.property ? expense.property.name : "Portfolio-wide",
          expense.category.name,
          expense.vendor,
          moneyCell(expense.amount_cents),
          expense.notes,
          expense.receipt_path ? "Yes" : "No",
          ...fields.map((def) =>
            customCell(def, Object.hasOwn(values, def.key) ? values[def.key] : undefined),
          ),
        ];
      }),
    );

    const filename = `expenses-${filters.from ?? "all"}-to-${filters.to ?? "all"}.csv`;
    return new Response(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        ...NO_STORE,
      },
    });
  } catch (error) {
    console.error("[api/reports/expenses]", error);
    return text("Something went wrong. Please try again.", 500);
  }
}
