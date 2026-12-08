"use server";

import { auth } from "@clerk/nextjs/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getCurrentAccount } from "@/actions/accounts";
import {
  paymentFormSchema,
  type PaymentFormInput,
  type RentPayment,
} from "@/lib/validations/payment";
import { fieldErrorsFromIssues } from "@/lib/validations/money";
import type { ActionResult } from "@/lib/validations/result";

const GENERIC_ERROR = "Something went wrong. Please try again.";
const LEASE_NOT_FOUND = "Lease not found";
const PAYMENT_NOT_FOUND = "Payment not found";
const OWNERS_ONLY = "Only an account owner can delete payments";

function friendlyError(context: string, error: { code?: string; message?: string }): string {
  console.error(`[actions/payments:${context}]`, error);
  if (error.code === "42501") return "You don't have permission to do that";
  return GENERIC_ERROR;
}

function revalidatePayments(leaseId: string): void {
  revalidatePath(`/leases/${leaseId}`);
  revalidatePath("/leases");
  revalidatePath("/dashboard");
}

export async function listPayments(leaseId: string): Promise<ActionResult<RentPayment[]>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };
  if (!z.uuid().safeParse(leaseId).success) return { ok: false, error: LEASE_NOT_FOUND };

  try {
    const current = await getCurrentAccount();
    if (!current.ok) return current;

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("rent_payments")
      .select()
      .eq("account_id", current.data.id)
      .eq("lease_id", leaseId)
      .order("period_month", { ascending: false })
      .order("paid_on", { ascending: false });
    if (error) return { ok: false, error: friendlyError("listPayments", error) };
    return { ok: true, data };
  } catch (error) {
    console.error("[actions/payments:listPayments]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

export async function createPayment(
  leaseId: string,
  input: PaymentFormInput,
): Promise<ActionResult<RentPayment>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };
  if (!z.uuid().safeParse(leaseId).success) return { ok: false, error: LEASE_NOT_FOUND };

  const parsed = paymentFormSchema.safeParse(input);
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
    const { data: lease, error: leaseError } = await supabase
      .from("leases")
      .select("id")
      .eq("id", leaseId)
      .eq("account_id", current.data.id)
      .maybeSingle();
    if (leaseError) return { ok: false, error: friendlyError("createPayment", leaseError) };
    if (!lease) return { ok: false, error: LEASE_NOT_FOUND };

    const { data, error } = await supabase
      .from("rent_payments")
      .insert({
        account_id: current.data.id,
        created_by: userId,
        lease_id: leaseId,
        amount_cents: v.amount,
        paid_on: v.paid_on,
        period_month: v.period_month,
        method: v.method,
        note: v.note,
      })
      .select()
      .single();
    if (error) {
      if (error.code === "23503") {
        console.error("[actions/payments:createPayment]", error);
        return { ok: false, error: LEASE_NOT_FOUND };
      }
      return { ok: false, error: friendlyError("createPayment", error) };
    }

    revalidatePayments(leaseId);
    return { ok: true, data };
  } catch (error) {
    console.error("[actions/payments:createPayment]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

export async function updatePayment(
  id: string,
  input: PaymentFormInput,
): Promise<ActionResult<RentPayment>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };
  if (!z.uuid().safeParse(id).success) return { ok: false, error: PAYMENT_NOT_FOUND };

  const parsed = paymentFormSchema.safeParse(input);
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
    const { data, error } = await supabase
      .from("rent_payments")
      .update({
        amount_cents: v.amount,
        paid_on: v.paid_on,
        period_month: v.period_month,
        method: v.method,
        note: v.note,
      })
      .eq("id", id)
      .eq("account_id", current.data.id)
      .select()
      .maybeSingle();
    if (error) return { ok: false, error: friendlyError("updatePayment", error) };
    if (!data) return { ok: false, error: PAYMENT_NOT_FOUND };

    revalidatePayments(data.lease_id);
    return { ok: true, data };
  } catch (error) {
    console.error("[actions/payments:updatePayment]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

export async function deletePayment(id: string): Promise<ActionResult<RentPayment>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };

  try {
    const current = await getCurrentAccount();
    if (!current.ok) return current;
    if (current.data.role !== "owner") return { ok: false, error: OWNERS_ONLY };
    if (!z.uuid().safeParse(id).success) return { ok: false, error: PAYMENT_NOT_FOUND };

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("rent_payments")
      .delete()
      .eq("id", id)
      .eq("account_id", current.data.id)
      .select()
      .maybeSingle();
    if (error) return { ok: false, error: friendlyError("deletePayment", error) };
    // RLS silently filters non-owner deletes, so 0 rows means missing or not permitted.
    if (!data) return { ok: false, error: OWNERS_ONLY };

    revalidatePayments(data.lease_id);
    return { ok: true, data };
  } catch (error) {
    console.error("[actions/payments:deletePayment]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}
