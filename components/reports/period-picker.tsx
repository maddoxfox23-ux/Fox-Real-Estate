"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ReportPeriod } from "@/lib/validations/report";

type Props = {
  tab: "pnl" | "portfolio";
  propertyId?: string;
  period: Pick<ReportPeriod, "kind" | "value" | "label" | "prev" | "next">;
};

export function PeriodPicker({ tab, propertyId, period }: Props) {
  const router = useRouter();
  const [draft, setDraft] = useState<string>(period.value);

  const hrefFor = (value: string): string => {
    const params = new URLSearchParams();
    params.set("tab", tab);
    params.set("period", value);
    if (tab === "pnl" && propertyId) params.set("propertyId", propertyId);
    return `/reports?${params.toString()}`;
  };

  const go = (value: string) => {
    router.push(hrefFor(value));
  };

  const switchKind = (kind: "month" | "year") => {
    if (kind === period.kind) return;
    // Month -> year keeps the year; year -> month starts at January of that year.
    go(kind === "year" ? period.value.slice(0, 4) : `${period.value.slice(0, 4)}-01`);
  };

  const applyDraft = () => {
    const valid =
      period.kind === "month" ? /^\d{4}-(0[1-9]|1[0-2])$/.test(draft) : /^\d{4}$/.test(draft);
    if (valid) go(draft);
  };

  return (
    <section aria-label="Report period" className="grid gap-3">
      <h2 className="text-xl font-semibold tracking-tight">{period.label}</h2>
      <div className="flex flex-wrap items-end gap-x-6 gap-y-4 rounded-xl border bg-card p-4 shadow-sm">
      <div className="grid gap-1.5">
        <span id="period-kind-label" className="text-sm font-medium">
          View by
        </span>
        <div role="group" aria-labelledby="period-kind-label" className="flex gap-2">
          <Button
            type="button"
            size="sm"
            variant={period.kind === "month" ? "default" : "outline"}
            aria-pressed={period.kind === "month"}
            onClick={() => switchKind("month")}
          >
            Month
          </Button>
          <Button
            type="button"
            size="sm"
            variant={period.kind === "year" ? "default" : "outline"}
            aria-pressed={period.kind === "year"}
            onClick={() => switchKind("year")}
          >
            Year
          </Button>
        </div>
      </div>

      <form
        className="flex items-end gap-2"
        aria-label="Choose period"
        onSubmit={(e) => {
          e.preventDefault();
          applyDraft();
        }}
      >
        <div className="grid gap-1.5">
          <Label htmlFor="period-input">{period.kind === "month" ? "Month" : "Year"}</Label>
          {period.kind === "month" ? (
            <Input
              id="period-input"
              type="month"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
            />
          ) : (
            <Input
              id="period-input"
              type="number"
              inputMode="numeric"
              min={2000}
              max={2100}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
            />
          )}
        </div>
        <Button type="submit" variant="outline">
          Go
        </Button>
      </form>

      <div className="flex items-center gap-2 sm:ml-auto">
        <Link
          href={hrefFor(period.prev)}
          className={buttonVariants({ variant: "outline", size: "sm" })}
          aria-label={`Previous ${period.kind}`}
        >
          Previous
        </Link>
        <Link
          href={hrefFor(period.next)}
          className={buttonVariants({ variant: "outline", size: "sm" })}
          aria-label={`Next ${period.kind}`}
        >
          Next
        </Link>
      </div>
      </div>
    </section>
  );
}
