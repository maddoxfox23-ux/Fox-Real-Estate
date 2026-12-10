import { auth } from "@clerk/nextjs/server";
import { getPortfolioReport } from "@/actions/reports";
import { REPORTS_FORBIDDEN } from "@/lib/validations/admin-types";
import { REPORTS_UPGRADE } from "@/lib/validations/billing";
import { moneyCell, toCsv, type CsvCell } from "@/lib/reports/csv";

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
    const result = await getPortfolioReport(params.get("period") ?? undefined);
    if (!result.ok) {
      if (result.error === REPORTS_FORBIDDEN || result.error === REPORTS_UPGRADE) {
        return text(result.error, 403);
      }
      return text(result.error, result.error === "Not signed in" ? 401 : 400);
    }
    const report = result.data;

    const rows: CsvCell[][] = [
      ...report.properties.map(
        (row): CsvCell[] => [
          "Property",
          row.propertyName,
          moneyCell(row.rentIncomeCents),
          moneyCell(row.bookingIncomeCents),
          moneyCell(row.incomeCents),
          moneyCell(row.expenseCents),
          moneyCell(row.netCents),
        ],
      ),
      [
        "Portfolio-wide",
        "Portfolio-wide expenses",
        null,
        null,
        null,
        moneyCell(report.portfolioWideExpenseCents),
        moneyCell(-report.portfolioWideExpenseCents),
      ],
      [
        "Total",
        "Total",
        moneyCell(report.totals.rentIncomeCents),
        moneyCell(report.totals.bookingIncomeCents),
        moneyCell(report.totals.incomeCents),
        moneyCell(report.totals.expenseCents),
        moneyCell(report.totals.netCents),
      ],
      ...report.expensesByCategory.map(
        (category): CsvCell[] => [
          "Expense category",
          category.categoryName,
          null,
          null,
          null,
          moneyCell(category.amountCents),
          null,
        ],
      ),
    ];

    const csv = toCsv(
      [
        "Section",
        "Name",
        "Rent income (USD)",
        "Booking income (USD)",
        "Total income (USD)",
        "Expenses (USD)",
        "Net (USD)",
      ],
      rows,
    );
    return new Response(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="portfolio-${report.period.value}.csv"`,
        ...NO_STORE,
      },
    });
  } catch (error) {
    console.error("[api/reports/portfolio]", error);
    return text("Something went wrong. Please try again.", 500);
  }
}
