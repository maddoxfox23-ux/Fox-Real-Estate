const STATS = [
  { label: "Rent collected this month", value: "$6,450" },
  { label: "Upcoming stays", value: "4" },
  { label: "Expenses this month", value: "$1,180" },
];

const ROWS = [
  { name: "Maple Street Duplex", detail: "Leased", amount: "$2,900 / mo" },
  { name: "Harbor View Cabin", detail: "Next guest in 3 days", amount: "$185 / night" },
  { name: "Oak Avenue House", detail: "Leased", amount: "$2,150 / mo" },
];

const BARS = [
  { label: "Income", value: "$7,200", width: "100%", color: "bg-success" },
  { label: "Expenses", value: "$1,180", width: "16%", color: "bg-destructive" },
];

/** A drawing of the dashboard in plain HTML. All figures are made up. */
export function ProductPreview() {
  return (
    <figure className="mx-auto mt-14 max-w-4xl text-left">
      <div className="rounded-2xl border border-white/15 bg-white/5 p-2 shadow-2xl shadow-blue-950/60 backdrop-blur">
        <div className="rounded-xl bg-white p-4 text-slate-900 sm:p-6">
          <p className="font-semibold">Dashboard</p>
          <ul className="mt-4 grid gap-3 sm:grid-cols-3">
            {STATS.map((stat) => (
              <li key={stat.label} className="rounded-lg border border-slate-200 p-3">
                <p className="text-xs text-slate-600">{stat.label}</p>
                <p className="mt-1 text-2xl font-semibold">{stat.value}</p>
              </li>
            ))}
          </ul>
          <div className="mt-3 grid gap-3 sm:grid-cols-[2fr_3fr]">
            <div className="rounded-lg border border-slate-200 p-3">
              <p className="text-xs text-slate-600">Income vs expenses this month</p>
              <p className="mt-2 text-2xl font-semibold">$6,020 net</p>
              <ul className="mt-3 grid gap-3">
                {BARS.map((bar) => (
                  <li key={bar.label} className="grid gap-1 text-xs">
                    <span className="flex justify-between">
                      <span className="text-slate-600">{bar.label}</span>
                      <span className="font-medium">{bar.value}</span>
                    </span>
                    <span className={`h-2 rounded-full ${bar.color}`} style={{ width: bar.width }} aria-hidden="true" />
                  </li>
                ))}
              </ul>
            </div>
            <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200 text-sm">
              {ROWS.map((row) => (
                <li key={row.name} className="flex items-center justify-between gap-3 px-3 py-2.5">
                  <span>
                    <span className="block font-medium">{row.name}</span>
                    <span className="block text-xs text-slate-600">{row.detail}</span>
                  </span>
                  <span className="whitespace-nowrap text-slate-700">{row.amount}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
      <figcaption className="mt-3 text-center text-xs text-slate-400">
        Illustration with made-up sample data.
      </figcaption>
    </figure>
  );
}
