"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PORTFOLIO_WIDE, PORTFOLIO_WIDE_LABEL } from "@/lib/validations/expense-constants";

type Option = { id: string; name: string };

type Props = {
  properties: Option[];
  categories: Option[];
  /** Current (already parsed) filter values. */
  values: { property: string; category: string; from: string | null; to: string | null };
  /** The saved-view choice in the URL, kept when filters change. */
  viewParam?: string;
};

export function ExpenseFilters({ properties, categories, values, viewParam }: Props) {
  const router = useRouter();
  const [property, setProperty] = useState<string>(values.property);
  const [category, setCategory] = useState<string>(values.category);
  const [from, setFrom] = useState<string>(values.from ?? "");
  const [to, setTo] = useState<string>(values.to ?? "");

  const propertyItems = [
    { value: "all", label: "All properties" },
    { value: PORTFOLIO_WIDE, label: PORTFOLIO_WIDE_LABEL },
    ...properties.map((p) => ({ value: p.id, label: p.name })),
  ];
  const categoryItems = [
    { value: "all", label: "All categories" },
    ...categories.map((c) => ({ value: c.id, label: c.name })),
  ];

  const apply = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const params = new URLSearchParams();
    if (property && property !== "all") params.set("property", property);
    if (category && category !== "all") params.set("category", category);
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    if (viewParam) params.set("view", viewParam);
    const query = params.toString();
    router.push(query ? `/expenses?${query}` : "/expenses");
  };

  const clear = () => {
    setProperty("all");
    setCategory("all");
    setFrom("");
    setTo("");
    router.push(viewParam ? `/expenses?view=${encodeURIComponent(viewParam)}` : "/expenses");
  };

  return (
    <form
      onSubmit={apply}
      aria-label="Filter expenses"
      className="grid gap-4 rounded-xl border bg-card p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-4"
    >
      <FormField id="expense-filter-property" label="Property">
        <Select
          items={propertyItems}
          value={property}
          onValueChange={(value) => setProperty(value ?? "all")}
        >
          <SelectTrigger id="expense-filter-property" className="w-full">
            <SelectValue placeholder="All properties" />
          </SelectTrigger>
          <SelectContent>
            {propertyItems.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </FormField>
      <FormField id="expense-filter-category" label="Category">
        <Select
          items={categoryItems}
          value={category}
          onValueChange={(value) => setCategory(value ?? "all")}
        >
          <SelectTrigger id="expense-filter-category" className="w-full">
            <SelectValue placeholder="All categories" />
          </SelectTrigger>
          <SelectContent>
            {categoryItems.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </FormField>
      <FormField id="expense-filter-from" label="From">
        <Input
          id="expense-filter-from"
          type="date"
          value={from}
          onChange={(e) => setFrom(e.target.value)}
        />
      </FormField>
      <FormField id="expense-filter-to" label="To">
        <Input
          id="expense-filter-to"
          type="date"
          value={to}
          onChange={(e) => setTo(e.target.value)}
        />
      </FormField>
      <div className="flex flex-wrap gap-3 sm:col-span-2 lg:col-span-4">
        <Button type="submit">Apply</Button>
        <Button type="button" variant="outline" onClick={clear}>
          Clear
        </Button>
      </div>
    </form>
  );
}
