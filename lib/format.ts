const usd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

export function formatUSD(value: number | null | undefined): string {
  if (value === null || value === undefined) return "—";
  return usd.format(value);
}
