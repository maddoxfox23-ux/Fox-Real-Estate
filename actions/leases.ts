"use server";

import { auth } from "@clerk/nextjs/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  customValuesDbError,
  prepareCustomValues,
  toCustomValues,
} from "@/lib/supabase/custom-fields";
import type { CustomValues, WithCustomValues } from "@/lib/validations/custom-fields-types";
import { getCurrentAccount } from "@/actions/accounts";
import {
  leaseFormSchema,
  type LeaseBalance,
  type LeaseFormInput,
  type LeaseListItem,
  type LeaseStatus,
  type PropertyOccupancy,
  type RentSummary,
} from "@/lib/validations/lease";
import { fieldErrorsFromIssues } from "@/lib/validations/money";
import type { Database, Tables } from "@/src/types/supabase";
import type { ActionResult } from "@/lib/validations/result";

type Lease = Tables<"leases">;
type BalanceRow = Database["public"]["Functions"]["lease_balances"]["Returns"][number];
type DbError = { code?: string; message?: string };

const GENERIC_ERROR = "Something went wrong. Please try again.";
const NOT_FOUND = "Lease not found";
const OWNERS_ONLY = "Only an account owner can delete leases";

const STATUS_RANK: Record<LeaseStatus, number> = { active: 0, upcoming: 1, ended: 2 };

function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

function friendlyError(context: string, error: DbError): string {
  console.error(`[actions/leases:${context}]`, error);
  if (error.code === "42501") return "You don't have permission to do that";
  return GENERIC_ERROR;
}

function mutationError(context: string, error: DbError): ActionResult<never> {
  if (error.code === "23P01") {
    console.error(`[actions/leases:${context}]`, error);
    const message = "This property already has an active or upcoming lease that overlaps these dates.";
    return { ok: false, error: message, fieldErrors: { start_date: [message] } };
  }
  if (error.code === "LS001") {
    console.error(`[actions/leases:${context}]`, error);
    const message = "Leases can only be added to long-term rental properties.";
    return { ok: false, error: message, fieldErrors: { property_id: [message] } };
  }
  if (error.code === "23503") {
    console.error(`[actions/leases:${context}]`, error);
    return { ok: false, error: "Choose a property and tenant from this account." };
  }
  return { ok: false, error: friendlyError(context, error) };
}

function toBalance(row: BalanceRow): LeaseBalance {
  return {
    periodMonth: row.period_month,
    rentDueThisMonthCents: row.rent_due_this_month_cents,
    paidThisMonthCents: row.paid_this_month_cents,
    outstandingCents: row.outstanding_cents,
    pastDueCents: row.past_due_cents,
    isOverdue: row.is_overdue,
    nextDueDate: row.next_due_date,
  };
}

function revalidateLeases(id?: string): void {
  revalidatePath("/leases");
  if (id) revalidatePath(`/leases/${id}`);
  revalidatePath("/dashboard");
}

type SupabaseClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;

/** Attaches property name, tenant name and balance to lease rows (follow-up queries, no embeds). */
async function hydrateLeases(
  supabase: SupabaseClient,
  accountId: string,
  leases: Lease[],
  balanceRows: BalanceRow[],
): Promise<ActionResult<LeaseListItem[]>> {
  if (leases.length === 0) return { ok: true, data: [] };

  const propertyIds = [...new Set(leases.map((l) => l.property_id))];
  const tenantIds = [...new Set(leases.map((l) => l.primary_tenant_id))];

  const [propertiesResult, tenantsResult] = await Promise.all([
    supabase.from("properties").select("id, name").eq("account_id", accountId).in("id", propertyIds),
    supabase
      .from("tenants")
      .select("id, full_name")
      .eq("account_id", accountId)
      .in("id", tenantIds),
  ]);
  const { data: properties, error: propertiesError } = propertiesResult;
  if (propertiesError) return { ok: false, error: friendlyError("hydrateLeases", propertiesError) };

  const { data: tenants, error: tenantsError } = tenantsResult;
  if (tenantsError) return { ok: false, error: friendlyError("hydrateLeases", tenantsError) };

  const propertyById = new Map(properties.map((p) => [p.id, p]));
  const tenantById = new Map(tenants.map((t) => [t.id, t]));
  const balanceByLease = new Map(balanceRows.map((b) => [b.lease_id, b]));

  return {
    ok: true,
    data: leases.map((lease) => {
      const balance = balanceByLease.get(lease.id);
      return {
        ...lease,
        property: propertyById.get(lease.property_id) ?? {
          id: lease.property_id,
          name: "Unknown property",
        },
        tenant: tenantById.get(lease.primary_tenant_id) ?? {
          id: lease.primary_tenant_id,
          full_name: "Unknown tenant",
        },
        balance: balance ? toBalance(balance) : null,
      };
    }),
  };
}

export async function listLeases(): Promise<ActionResult<LeaseListItem[]>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };

  try {
    const current = await getCurrentAccount();
    if (!current.ok) return current;

    const supabase = await createSupabaseServerClient();
    const [leasesResult, balancesResult] = await Promise.all([
      supabase
        .from("leases")
        .select()
        .eq("account_id", current.data.id)
        .order("start_date", { ascending: false }),
      supabase.rpc("lease_balances", { p_as_of: todayUtc() }).eq("account_id", current.data.id),
    ]);
    const { data: leases, error } = leasesResult;
    if (error) return { ok: false, error: friendlyError("listLeases", error) };

    const { data: balances, error: balanceError } = balancesResult;
    if (balanceError) return { ok: false, error: friendlyError("listLeases", balanceError) };

    const hydrated = await hydrateLeases(supabase, current.data.id, leases, balances);
    if (!hydrated.ok) return hydrated;

    // Status (active, upcoming, ended), then start_date desc (stable sort keeps the query order).
    const sorted = [...hydrated.data].sort(
      (a, b) =>
        STATUS_RANK[a.status] - STATUS_RANK[b.status] ||
        (a.start_date < b.start_date ? 1 : a.start_date > b.start_date ? -1 : 0),
    );
    return { ok: true, data: sorted };
  } catch (error) {
    console.error("[actions/leases:listLeases]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

export async function getLease(
  id: string,
): Promise<ActionResult<LeaseListItem & { customValues: CustomValues }>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };
  if (!z.uuid().safeParse(id).success) return { ok: false, error: NOT_FOUND };

  try {
    const current = await getCurrentAccount();
    if (!current.ok) return current;

    const supabase = await createSupabaseServerClient();
    const [leaseResult, balancesResult] = await Promise.all([
      supabase
        .from("leases")
        .select()
        .eq("id", id)
        .eq("account_id", current.data.id)
        .maybeSingle(),
      supabase
        .rpc("lease_balances", { p_as_of: todayUtc() })
        .eq("account_id", current.data.id)
        .eq("lease_id", id),
    ]);
    const { data: lease, error } = leaseResult;
    if (error) return { ok: false, error: friendlyError("getLease", error) };
    if (!lease) return { ok: false, error: NOT_FOUND };

    const { data: balances, error: balanceError } = balancesResult;
    if (balanceError) return { ok: false, error: friendlyError("getLease", balanceError) };

    const hydrated = await hydrateLeases(supabase, current.data.id, [lease], balances);
    if (!hydrated.ok) return hydrated;
    const item = hydrated.data[0];
    if (!item) return { ok: false, error: NOT_FOUND };
    return { ok: true, data: { ...item, customValues: toCustomValues(item.custom_values) } };
  } catch (error) {
    console.error("[actions/leases:getLease]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

export async function createLease(
  input: WithCustomValues<LeaseFormInput>,
): Promise<ActionResult<Lease>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };

  const parsed = leaseFormSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: "Please fix the highlighted fields",
      fieldErrors: fieldErrorsFromIssues(parsed.error.issues),
    };
  }
  const v = parsed.data;

  try {
    const current = await getCurrentAccount();
    if (!current.ok) return current;

    const supabase = await createSupabaseServerClient();
    const custom = await prepareCustomValues(
      supabase,
      current.data.id,
      "leases",
      input.customValues,
      null,
    );
    if (!custom.ok) return custom;

    const { data, error } = await supabase
      .from("leases")
      .insert({
        ...(custom.values && { custom_values: custom.values }),
        account_id: current.data.id,
        created_by: userId,
        property_id: v.property_id,
        primary_tenant_id: v.primary_tenant_id,
        start_date: v.start_date,
        end_date: v.end_date,
        monthly_rent_cents: v.monthly_rent,
        due_day: v.due_day,
        security_deposit_cents: v.security_deposit,
        status: v.status,
        notes: v.notes,
      })
      .select()
      .single();
    if (error) {
      const failure = await customValuesDbError(supabase, current.data.id, "leases", error);
      return failure ?? mutationError("createLease", error);
    }

    revalidateLeases(data.id);
    return { ok: true, data };
  } catch (error) {
    console.error("[actions/leases:createLease]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

export async function updateLease(
  id: string,
  input: WithCustomValues<LeaseFormInput>,
): Promise<ActionResult<Lease>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };
  if (!z.uuid().safeParse(id).success) return { ok: false, error: NOT_FOUND };

  const parsed = leaseFormSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: "Please fix the highlighted fields",
      fieldErrors: fieldErrorsFromIssues(parsed.error.issues),
    };
  }
  const v = parsed.data;

  try {
    const current = await getCurrentAccount();
    if (!current.ok) return current;

    const supabase = await createSupabaseServerClient();
    let customValues: CustomValues | undefined;
    if (input.customValues !== undefined) {
      const { data: existing, error: existingError } = await supabase
        .from("leases")
        .select("custom_values")
        .eq("id", id)
        .eq("account_id", current.data.id)
        .maybeSingle();
      if (existingError) return { ok: false, error: friendlyError("updateLease", existingError) };
      if (!existing) return { ok: false, error: NOT_FOUND };
      const custom = await prepareCustomValues(
        supabase,
        current.data.id,
        "leases",
        input.customValues,
        existing,
      );
      if (!custom.ok) return custom;
      customValues = custom.values;
    }

    const { data, error } = await supabase
      .from("leases")
      .update({
        ...(customValues && { custom_values: customValues }),
        property_id: v.property_id,
        primary_tenant_id: v.primary_tenant_id,
        start_date: v.start_date,
        end_date: v.end_date,
        monthly_rent_cents: v.monthly_rent,
        due_day: v.due_day,
        security_deposit_cents: v.security_deposit,
        status: v.status,
        notes: v.notes,
      })
      .eq("id", id)
      .eq("account_id", current.data.id)
      .select()
      .maybeSingle();
    if (error) {
      const failure = await customValuesDbError(supabase, current.data.id, "leases", error);
      return failure ?? mutationError("updateLease", error);
    }
    if (!data) return { ok: false, error: NOT_FOUND };

    revalidateLeases(id);
    return { ok: true, data };
  } catch (error) {
    console.error("[actions/leases:updateLease]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

export async function deleteLease(id: string): Promise<ActionResult<Lease>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };

  try {
    const current = await getCurrentAccount();
    if (!current.ok) return current;
    if (current.data.role !== "owner") return { ok: false, error: OWNERS_ONLY };
    if (!z.uuid().safeParse(id).success) return { ok: false, error: NOT_FOUND };

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("leases")
      .delete()
      .eq("id", id)
      .eq("account_id", current.data.id)
      .select()
      .maybeSingle();
    if (error) return { ok: false, error: friendlyError("deleteLease", error) };
    // RLS silently filters non-owner deletes, so 0 rows means missing or not permitted.
    if (!data) return { ok: false, error: OWNERS_ONLY };

    revalidateLeases(id);
    return { ok: true, data };
  } catch (error) {
    console.error("[actions/leases:deleteLease]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

/** Leases with status 'active' whose date range covers `asOf`, for the account. */
async function listActiveCoveringLeases(
  supabase: SupabaseClient,
  accountId: string,
  asOf: string,
): Promise<{ data: Lease[]; error: null } | { data: null; error: DbError }> {
  const { data, error } = await supabase
    .from("leases")
    .select()
    .eq("account_id", accountId)
    .eq("status", "active")
    .lte("start_date", asOf)
    .or(`end_date.is.null,end_date.gte.${asOf}`);
  if (error) return { data: null, error };
  return { data, error: null };
}

export async function getPropertyOccupancy(): Promise<ActionResult<PropertyOccupancy>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };

  try {
    const current = await getCurrentAccount();
    if (!current.ok) return current;

    const supabase = await createSupabaseServerClient();
    const leases = await listActiveCoveringLeases(supabase, current.data.id, todayUtc());
    if (leases.error) return { ok: false, error: friendlyError("getPropertyOccupancy", leases.error) };
    if (leases.data.length === 0) return { ok: true, data: {} };

    const { data: tenants, error: tenantsError } = await supabase
      .from("tenants")
      .select("id, full_name")
      .eq("account_id", current.data.id)
      .in("id", [...new Set(leases.data.map((l) => l.primary_tenant_id))]);
    if (tenantsError) {
      return { ok: false, error: friendlyError("getPropertyOccupancy", tenantsError) };
    }
    const nameById = new Map(tenants.map((t) => [t.id, t.full_name]));

    const occupancy: PropertyOccupancy = {};
    for (const lease of leases.data) {
      if (occupancy[lease.property_id]) continue;
      occupancy[lease.property_id] = {
        leaseId: lease.id,
        tenantName: nameById.get(lease.primary_tenant_id) ?? "Unknown tenant",
        monthlyRentCents: lease.monthly_rent_cents,
      };
    }
    return { ok: true, data: occupancy };
  } catch (error) {
    console.error("[actions/leases:getPropertyOccupancy]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

export async function getRentSummary(): Promise<ActionResult<RentSummary>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };

  try {
    const current = await getCurrentAccount();
    if (!current.ok) return current;

    const asOf = todayUtc();
    const supabase = await createSupabaseServerClient();

    const [propertiesResult, covering, balancesResult] = await Promise.all([
      supabase
        .from("properties")
        .select("id")
        .eq("account_id", current.data.id)
        .eq("property_type", "long_term_rental")
        .neq("status", "sold"),
      listActiveCoveringLeases(supabase, current.data.id, asOf),
      supabase.rpc("lease_balances", { p_as_of: asOf }).eq("account_id", current.data.id),
    ]);

    const { data: properties, error: propertiesError } = propertiesResult;
    if (propertiesError) {
      return { ok: false, error: friendlyError("getRentSummary", propertiesError) };
    }
    const longTermIds = new Set(properties.map((p) => p.id));

    if (covering.error) return { ok: false, error: friendlyError("getRentSummary", covering.error) };

    const rollLeases = covering.data.filter((l) => longTermIds.has(l.property_id));
    const occupied = new Set(rollLeases.map((l) => l.property_id));
    const monthlyRentRollCents = rollLeases.reduce((sum, l) => sum + l.monthly_rent_cents, 0);

    const { data: balances, error: balanceError } = balancesResult;
    if (balanceError) return { ok: false, error: friendlyError("getRentSummary", balanceError) };

    let overdueCount = 0;
    let outstandingCents = 0;
    for (const row of balances) {
      if (row.status !== "active") continue;
      if (row.is_overdue) overdueCount += 1;
      outstandingCents += row.outstanding_cents;
    }

    return {
      ok: true,
      data: {
        longTermPropertyCount: longTermIds.size,
        occupiedCount: occupied.size,
        vacantCount: longTermIds.size - occupied.size,
        monthlyRentRollCents,
        overdueCount,
        outstandingCents,
      },
    };
  } catch (error) {
    console.error("[actions/leases:getRentSummary]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}
