"use server";

import { auth } from "@clerk/nextjs/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getCurrentAccount } from "@/actions/accounts";
import { hasPermission } from "@/lib/auth/permissions";
import { planGateError } from "@/lib/auth/plan";
import { REPORTS_FORBIDDEN } from "@/lib/validations/admin-types";
import {
  resolvePeriod,
  type CategoryAmount,
  type IncomeExpenseSummary,
  type PnlFigures,
  type PortfolioPropertyRow,
  type PortfolioReport,
  type PropertyPnl,
} from "@/lib/validations/report";
import type { Database } from "@/src/types/supabase";
import type { ActionResult } from "@/lib/validations/result";

type DbError = { code?: string; message?: string };
type SupabaseClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;
type PnlRow = Database["public"]["Functions"]["report_property_pnl"]["Returns"][number];
type CategoryRow = Database["public"]["Functions"]["report_expense_categories"]["Returns"][number];

const GENERIC_ERROR = "Something went wrong. Please try again.";
const PROPERTY_NOT_FOUND = "Property not found";

function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

function friendlyError(context: string, error: DbError): string {
  console.error(`[actions/reports:${context}]`, error);
  if (error.code === "42501") return "You don't have permission to do that";
  return GENERIC_ERROR;
}

function figuresFrom(row: PnlRow | undefined): PnlFigures {
  return {
    rentIncomeCents: Number(row?.rent_income_cents ?? 0),
    bookingIncomeCents: Number(row?.booking_income_cents ?? 0),
    incomeCents: Number(row?.income_cents ?? 0),
    expenseCents: Number(row?.expense_cents ?? 0),
    netCents: Number(row?.net_cents ?? 0),
  };
}

/** Groups category rows by category id, adds names (follow-up query), sorts amount desc then name. */
async function categoryAmounts(
  supabase: SupabaseClient,
  rows: CategoryRow[],
): Promise<{ ok: true; data: CategoryAmount[] } | { ok: false; error: string }> {
  if (rows.length === 0) return { ok: true, data: [] };

  const totals = new Map<string, { amountCents: number; count: number }>();
  for (const row of rows) {
    const entry = totals.get(row.category_id) ?? { amountCents: 0, count: 0 };
    entry.amountCents += Number(row.expense_cents);
    entry.count += Number(row.expense_count);
    totals.set(row.category_id, entry);
  }

  const { data: categories, error } = await supabase
    .from("expense_categories")
    .select("id, name")
    .in("id", [...totals.keys()]);
  if (error) return { ok: false, error: friendlyError("categoryAmounts", error) };
  const nameById = new Map(categories.map((c) => [c.id, c.name]));

  const data = [...totals.entries()]
    .map(([categoryId, entry]) => ({
      categoryId,
      categoryName: nameById.get(categoryId) ?? "Unknown category",
      amountCents: entry.amountCents,
      count: entry.count,
    }))
    .sort((a, b) => b.amountCents - a.amountCents || a.categoryName.localeCompare(b.categoryName));
  return { ok: true, data };
}

/** Income and expense totals for a date range, including portfolio-wide expenses. */
async function rangeTotals(
  supabase: SupabaseClient,
  accountId: string,
  from: string,
  to: string,
): Promise<
  | { ok: true; data: { incomeCents: number; expenseCents: number; netCents: number } }
  | { ok: false; error: string }
> {
  const [pnlResult, categoryResult] = await Promise.all([
    supabase.rpc("report_property_pnl", { p_from: from, p_to: to }).eq("account_id", accountId),
    supabase.rpc("report_expense_categories", { p_from: from, p_to: to }).eq("account_id", accountId),
  ]);
  const { data: pnl, error } = pnlResult;
  if (error) return { ok: false, error: friendlyError("rangeTotals", error) };

  const { data: categories, error: categoryError } = categoryResult;
  if (categoryError) return { ok: false, error: friendlyError("rangeTotals", categoryError) };

  let incomeCents = 0;
  let expenseCents = 0;
  for (const row of pnl) {
    incomeCents += Number(row.income_cents);
    expenseCents += Number(row.expense_cents);
  }
  for (const row of categories) {
    if (row.property_id === null) expenseCents += Number(row.expense_cents);
  }
  return { ok: true, data: { incomeCents, expenseCents, netCents: incomeCents - expenseCents } };
}

export async function getPropertyPnl(
  propertyId: string,
  period?: string,
): Promise<ActionResult<PropertyPnl>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };
  if (!z.uuid().safeParse(propertyId).success) return { ok: false, error: PROPERTY_NOT_FOUND };

  try {
    const current = await getCurrentAccount();
    if (!current.ok) return current;
    if (!(await hasPermission(current.data.id, "reports", "read"))) {
      return { ok: false, error: REPORTS_FORBIDDEN };
    }
    const gate = await planGateError(current.data.id, "reports");
    if (gate) return { ok: false, error: gate };

    const resolved = resolvePeriod(period, todayUtc());
    const supabase = await createSupabaseServerClient();

    const [propertyResult, pnlResult, categoryResult] = await Promise.all([
      supabase
        .from("properties")
        .select("id, name")
        .eq("id", propertyId)
        .eq("account_id", current.data.id)
        .maybeSingle(),
      supabase
        .rpc("report_property_pnl", { p_from: resolved.from, p_to: resolved.to })
        .eq("account_id", current.data.id)
        .eq("property_id", propertyId),
      supabase
        .rpc("report_expense_categories", { p_from: resolved.from, p_to: resolved.to })
        .eq("account_id", current.data.id)
        .eq("property_id", propertyId),
    ]);
    const { data: property, error: propertyError } = propertyResult;
    if (propertyError) return { ok: false, error: friendlyError("getPropertyPnl", propertyError) };
    if (!property) return { ok: false, error: PROPERTY_NOT_FOUND };

    const { data: pnlRows, error: pnlError } = pnlResult;
    if (pnlError) return { ok: false, error: friendlyError("getPropertyPnl", pnlError) };

    const { data: categoryRows, error: categoryError } = categoryResult;
    if (categoryError) return { ok: false, error: friendlyError("getPropertyPnl", categoryError) };

    const categories = await categoryAmounts(supabase, categoryRows);
    if (!categories.ok) return categories;

    return {
      ok: true,
      data: {
        ...figuresFrom(pnlRows[0]),
        property: { id: property.id, name: property.name },
        period: resolved,
        expensesByCategory: categories.data,
      },
    };
  } catch (error) {
    console.error("[actions/reports:getPropertyPnl]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

/**
 * Invariant: totals.netCents === sum(properties.netCents) - portfolioWideExpenseCents.
 */
export async function getPortfolioReport(period?: string): Promise<ActionResult<PortfolioReport>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };

  try {
    const current = await getCurrentAccount();
    if (!current.ok) return current;
    if (!(await hasPermission(current.data.id, "reports", "read"))) {
      return { ok: false, error: REPORTS_FORBIDDEN };
    }
    const gate = await planGateError(current.data.id, "reports");
    if (gate) return { ok: false, error: gate };

    const resolved = resolvePeriod(period, todayUtc());
    const supabase = await createSupabaseServerClient();

    const [pnlResult, categoryResult, propertiesResult] = await Promise.all([
      supabase
        .rpc("report_property_pnl", { p_from: resolved.from, p_to: resolved.to })
        .eq("account_id", current.data.id),
      supabase
        .rpc("report_expense_categories", { p_from: resolved.from, p_to: resolved.to })
        .eq("account_id", current.data.id),
      supabase.from("properties").select("id, name, status").eq("account_id", current.data.id),
    ]);
    const { data: pnlRows, error: pnlError } = pnlResult;
    if (pnlError) return { ok: false, error: friendlyError("getPortfolioReport", pnlError) };

    const { data: categoryRows, error: categoryError } = categoryResult;
    if (categoryError) {
      return { ok: false, error: friendlyError("getPortfolioReport", categoryError) };
    }

    const { data: properties, error: propertiesError } = propertiesResult;
    if (propertiesError) {
      return { ok: false, error: friendlyError("getPortfolioReport", propertiesError) };
    }
    const propertyById = new Map(properties.map((p) => [p.id, p]));

    const rows: PortfolioPropertyRow[] = [];
    for (const row of pnlRows) {
      const property = propertyById.get(row.property_id);
      const figures = figuresFrom(row);
      const hasActivity =
        figures.rentIncomeCents !== 0 ||
        figures.bookingIncomeCents !== 0 ||
        figures.incomeCents !== 0 ||
        figures.expenseCents !== 0 ||
        figures.netCents !== 0;
      if (property?.status === "sold" && !hasActivity) continue;
      rows.push({
        propertyId: row.property_id,
        propertyName: property?.name ?? "Unknown property",
        ...figures,
      });
    }
    rows.sort((a, b) => a.propertyName.localeCompare(b.propertyName));

    const wideRows = categoryRows.filter((row) => row.property_id === null);
    const portfolioWideExpenseCents = wideRows.reduce(
      (sum, row) => sum + Number(row.expense_cents),
      0,
    );

    const [wide, all] = await Promise.all([
      categoryAmounts(supabase, wideRows),
      categoryAmounts(supabase, categoryRows),
    ]);
    if (!wide.ok) return wide;
    if (!all.ok) return all;

    let rentIncomeCents = 0;
    let bookingIncomeCents = 0;
    let incomeCents = 0;
    let propertyExpenseCents = 0;
    for (const row of rows) {
      rentIncomeCents += row.rentIncomeCents;
      bookingIncomeCents += row.bookingIncomeCents;
      incomeCents += row.incomeCents;
      propertyExpenseCents += row.expenseCents;
    }
    const expenseCents = propertyExpenseCents + portfolioWideExpenseCents;

    return {
      ok: true,
      data: {
        period: resolved,
        properties: rows,
        portfolioWideExpenseCents,
        portfolioWideByCategory: wide.data,
        expensesByCategory: all.data,
        totals: {
          rentIncomeCents,
          bookingIncomeCents,
          incomeCents,
          expenseCents,
          netCents: incomeCents - expenseCents,
        },
      },
    };
  } catch (error) {
    console.error("[actions/reports:getPortfolioReport]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

export async function getIncomeExpenseSummary(): Promise<ActionResult<IncomeExpenseSummary>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };

  try {
    const current = await getCurrentAccount();
    if (!current.ok) return current;
    if (!(await hasPermission(current.data.id, "reports", "read"))) {
      return { ok: false, error: REPORTS_FORBIDDEN };
    }

    const today = todayUtc();
    const month = resolvePeriod(today.slice(0, 7), today);
    const year = today.slice(0, 4);
    const supabase = await createSupabaseServerClient();

    const [thisMonth, yearToDate] = await Promise.all([
      rangeTotals(supabase, current.data.id, month.from, month.to),
      rangeTotals(supabase, current.data.id, `${year}-01-01`, today),
    ]);
    if (!thisMonth.ok) return thisMonth;
    if (!yearToDate.ok) return yearToDate;

    return {
      ok: true,
      data: { month: month.value, year, thisMonth: thisMonth.data, yearToDate: yearToDate.data },
    };
  } catch (error) {
    console.error("[actions/reports:getIncomeExpenseSummary]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}
