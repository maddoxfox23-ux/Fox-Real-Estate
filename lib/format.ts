const usd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

const usdCents = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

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
];

export function formatUSD(value: number | null | undefined): string {
  if (value === null || value === undefined) return "—";
  return usd.format(value);
}

/** Integer cents -> "$1,250.00". */
export function formatCents(cents: number): string {
  // `cents === 0` also catches -0, which would otherwise print as "-$0.00".
  return usdCents.format(cents === 0 ? 0 : cents / 100);
}

function parseDateParts(date: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(date);
  if (!match) return null;
  return { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
}

/** "YYYY-MM-DD" -> "Dec 7, 2026" (parsed manually to avoid time zone shifts). */
export function formatDate(date: string): string {
  const parts = parseDateParts(date);
  if (!parts || parts.month < 1 || parts.month > 12) return date;
  return `${MONTH_NAMES[parts.month - 1].slice(0, 3)} ${parts.day}, ${parts.year}`;
}

/** "YYYY-MM-01" -> "December 2026". */
export function formatMonth(date: string): string {
  const parts = parseDateParts(date);
  if (!parts || parts.month < 1 || parts.month > 12) return date;
  return `${MONTH_NAMES[parts.month - 1]} ${parts.year}`;
}
