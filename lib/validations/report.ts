/** Client-safe report types and period helper. No server imports. Pure UTC date math. */

export type ReportPeriod = {
  kind: "month" | "year";
  /** "YYYY-MM" or "YYYY" */
  value: string;
  /** "YYYY-MM-DD" first day */
  from: string;
  /** "YYYY-MM-DD" last day (inclusive) */
  to: string;
  /** "January 2027" or "2027" */
  label: string;
  prev: string;
  next: string;
};

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

const MONTH_PATTERN = /^(\d{4})-(0[1-9]|1[0-2])$/;
const YEAR_PATTERN = /^\d{4}$/;
const MIN_YEAR = 2000;
const MAX_YEAR = 2100;

function pad(n: number, width: number): string {
  return String(n).padStart(width, "0");
}

function monthValue(year: number, monthIndex: number): string {
  const d = new Date(Date.UTC(year, monthIndex, 1));
  return `${pad(d.getUTCFullYear(), 4)}-${pad(d.getUTCMonth() + 1, 2)}`;
}

function monthPeriod(year: number, monthIndex: number): ReportPeriod {
  const lastDay = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const value = monthValue(year, monthIndex);
  return {
    kind: "month",
    value,
    from: `${value}-01`,
    to: `${value}-${pad(lastDay, 2)}`,
    label: `${MONTH_NAMES[monthIndex]} ${year}`,
    prev: monthValue(year, monthIndex - 1),
    next: monthValue(year, monthIndex + 1),
  };
}

/**
 * Pure. Valid "YYYY-MM" (01-12) or "YYYY" (2000-2100); otherwise the CURRENT UTC MONTH
 * derived from todayUtc ("YYYY-MM-DD").
 */
export function resolvePeriod(input: string | null | undefined, todayUtc: string): ReportPeriod {
  const trimmed = typeof input === "string" ? input.trim() : "";

  const monthMatch = MONTH_PATTERN.exec(trimmed);
  if (monthMatch) {
    const year = Number(monthMatch[1]);
    if (year >= MIN_YEAR && year <= MAX_YEAR) return monthPeriod(year, Number(monthMatch[2]) - 1);
  } else if (YEAR_PATTERN.test(trimmed)) {
    const year = Number(trimmed);
    if (year >= MIN_YEAR && year <= MAX_YEAR) {
      return {
        kind: "year",
        value: pad(year, 4),
        from: `${pad(year, 4)}-01-01`,
        to: `${pad(year, 4)}-12-31`,
        label: pad(year, 4),
        prev: pad(year - 1, 4),
        next: pad(year + 1, 4),
      };
    }
  }

  const todayMatch = /^(\d{4})-(\d{2})-\d{2}$/.exec(todayUtc);
  const year = todayMatch ? Number(todayMatch[1]) : MIN_YEAR;
  const monthIndex = todayMatch ? Number(todayMatch[2]) - 1 : 0;
  return monthPeriod(year, Math.min(Math.max(monthIndex, 0), 11));
}

export type CategoryAmount = {
  categoryId: string;
  categoryName: string;
  amountCents: number;
  count: number;
};

export type PnlFigures = {
  rentIncomeCents: number;
  bookingIncomeCents: number;
  incomeCents: number;
  expenseCents: number;
  netCents: number;
};

export type PropertyPnl = PnlFigures & {
  property: { id: string; name: string };
  period: ReportPeriod;
  expensesByCategory: CategoryAmount[];
};

export type PortfolioPropertyRow = PnlFigures & { propertyId: string; propertyName: string };

export type PortfolioReport = {
  period: ReportPeriod;
  /** name asc; sold properties only if any figure is non-zero */
  properties: PortfolioPropertyRow[];
  /** expenses with property_id null */
  portfolioWideExpenseCents: number;
  portfolioWideByCategory: CategoryAmount[];
  /** ALL expenses in the period (property + portfolio-wide) */
  expensesByCategory: CategoryAmount[];
  /** income = sum of property rows; expenseCents = sum property expenses + portfolioWideExpenseCents; net = income - expense */
  totals: PnlFigures;
};

export type IncomeExpenseSummary = {
  /** "YYYY-MM" current UTC month */
  month: string;
  /** "YYYY" */
  year: string;
  thisMonth: { incomeCents: number; expenseCents: number; netCents: number };
  yearToDate: { incomeCents: number; expenseCents: number; netCents: number };
};
