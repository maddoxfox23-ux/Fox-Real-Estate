import type { ReactNode } from "react";
import { formatCustomValue } from "@/components/custom-fields/custom-fields-display";
import { TD, TD_NUM, TH, TH_NUM } from "@/components/layout/data-table";
import type { ListViewSetup } from "@/components/views/load-list-view";
import { toCustomValues } from "@/lib/supabase/custom-fields";
import { cn } from "@/lib/utils";
import type { CustomFieldDef } from "@/lib/validations/custom-fields-types";
import { LIST_COLUMNS } from "@/lib/validations/view-catalog";
import type { ListEntity } from "@/lib/validations/view-types";
import type { Json } from "@/src/types/supabase";

/** Server components only. */
type SortValue = string | number | null | undefined;

export type Column<Row> = {
  numeric?: boolean;
  nowrap?: boolean;
  /** Set on the column that names the row: it renders as the row header with this class. */
  rowHeader?: string;
  render: (row: Row) => ReactNode;
  sort?: (row: Row) => SortValue;
};

type ShownColumn<Row> = Column<Row> & { key: string; label: string };

function customColumn<Row extends { custom_values: Json }>(def: CustomFieldDef): Column<Row> {
  const value = (row: Row) => toCustomValues(row.custom_values)[def.key];
  return {
    numeric: def.fieldType === "number" || def.fieldType === "money_cents",
    nowrap: def.fieldType === "date",
    render: (row) => formatCustomValue(def, value(row)),
    sort: (row) => {
      const v = value(row);
      if (typeof v === "boolean") return v ? 1 : 0;
      if (def.fieldType === "choice") return def.options.find((o) => o.value === v)?.label;
      return v;
    },
  };
}

/** Empty values go last in both directions. */
function compare(a: SortValue, b: SortValue, direction: 1 | -1): number {
  const aEmpty = a === null || a === undefined || a === "";
  const bEmpty = b === null || b === undefined || b === "";
  if (aEmpty || bEmpty) return Number(aEmpty) - Number(bEmpty);
  if (typeof a === "number" && typeof b === "number") return (a - b) * direction;
  return String(a).localeCompare(String(b), "en-US", { numeric: true }) * direction;
}

/** The columns to show and the rows in order. With no active view: the standard columns, rows untouched. */
export function applyView<Row extends { custom_values: Json }>(
  entity: ListEntity,
  standard: Record<string, Column<Row>>,
  { active, defs }: ListViewSetup,
  rows: Row[],
): { columns: ShownColumn<Row>[]; rows: Row[] } {
  const all = new Map<string, ShownColumn<Row>>();
  for (const { key, label } of LIST_COLUMNS[entity]) all.set(key, { ...standard[key], key, label });
  for (const def of defs) {
    const key = `custom.${def.key}`;
    all.set(key, { ...customColumn<Row>(def), key, label: def.label });
  }

  const keys = active?.columns ?? LIST_COLUMNS[entity].map((c) => c.key);
  const columns = keys.flatMap((key) => all.get(key) ?? []);

  const sortBy = active?.sort ? all.get(active.sort.key)?.sort : undefined;
  const direction = active?.sort?.dir === "desc" ? -1 : 1;
  return {
    columns,
    rows: sortBy ? [...rows].sort((a, b) => compare(sortBy(a), sortBy(b), direction)) : rows,
  };
}

export function HeaderCells<Row>({ columns }: { columns: ShownColumn<Row>[] }) {
  return columns.map((column) => (
    <th key={column.key} scope="col" className={column.numeric ? TH_NUM : TH}>
      {column.label}
    </th>
  ));
}

export function RowCells<Row>({ columns, row }: { columns: ShownColumn<Row>[]; row: Row }) {
  return columns.map((column) =>
    column.rowHeader ? (
      <th key={column.key} scope="row" className={`${TD} text-left ${column.rowHeader}`}>
        {column.render(row)}
      </th>
    ) : (
      <td
        key={column.key}
        className={cn(column.numeric ? TD_NUM : TD, column.nowrap && "whitespace-nowrap")}
      >
        {column.render(row)}
      </td>
    ),
  );
}
