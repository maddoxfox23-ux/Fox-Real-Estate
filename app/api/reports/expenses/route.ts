import { auth } from "@clerk/nextjs/server";
import { listExpenses } from "@/actions/expenses";
import { hasPermission } from "@/lib/auth/permissions";
import { moneyCell, toCsv } from "@/lib/reports/csv";
import { getCurrentAccountCached } from "@/lib/supabase/current-account";
import { REPORTS_FORBIDDEN } from "@/lib/validations/admin-types";
import { parseExpenseFilters } from "@/lib/validations/expense";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

function text(message: string, status: number): Response {
  return new Response(message, {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8", ...NO_STORE },
  });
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

    const csv = toCsv(
      ["Date", "Property", "Category", "Vendor", "Amount (USD)", "Notes", "Receipt"],
      result.data.map((expense) => [
        expense.expense_date,
        expense.property ? expense.property.name : "Portfolio-wide",
        expense.category.name,
        expense.vendor,
        moneyCell(expense.amount_cents),
        expense.notes,
        expense.receipt_path ? "Yes" : "No",
      ]),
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
