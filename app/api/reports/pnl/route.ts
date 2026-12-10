import { auth } from "@clerk/nextjs/server";
import { getPropertyPnl } from "@/actions/reports";
import { REPORTS_FORBIDDEN } from "@/lib/validations/admin-types";
import { REPORTS_UPGRADE } from "@/lib/validations/billing";
import { asciiSlug, moneyCell, toCsv, type CsvCell } from "@/lib/reports/csv";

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
    const params = new URL(request.url).searchParams;
    const propertyId = params.get("propertyId");
    if (!propertyId) return text("Property not found", 400);

    const result = await getPropertyPnl(propertyId, params.get("period") ?? undefined);
    if (!result.ok) {
      if (result.error === "Not signed in") return text(result.error, 401);
      if (result.error === REPORTS_FORBIDDEN || result.error === REPORTS_UPGRADE) {
        return text(result.error, 403);
      }
      return text(result.error, result.error === "Property not found" ? 404 : 400);
    }
    const pnl = result.data;
    const name = pnl.property.name;
    const label = pnl.period.label;

    const rows: CsvCell[][] = [
      [name, label, "Income", "Rent", moneyCell(pnl.rentIncomeCents)],
      [name, label, "Income", "Bookings", moneyCell(pnl.bookingIncomeCents)],
      [name, label, "Income", "Total income", moneyCell(pnl.incomeCents)],
      ...pnl.expensesByCategory.map(
        (category): CsvCell[] => [
          name,
          label,
          "Expenses",
          category.categoryName,
          moneyCell(category.amountCents),
        ],
      ),
      [name, label, "Expenses", "Total expenses", moneyCell(pnl.expenseCents)],
      [name, label, "Net", "Net profit", moneyCell(pnl.netCents)],
    ];

    const csv = toCsv(["Property", "Period", "Section", "Item", "Amount (USD)"], rows);
    const filename = `pnl-${asciiSlug(name, "property")}-${pnl.period.value}.csv`;
    return new Response(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        ...NO_STORE,
      },
    });
  } catch (error) {
    console.error("[api/reports/pnl]", error);
    return text("Something went wrong. Please try again.", 500);
  }
}
