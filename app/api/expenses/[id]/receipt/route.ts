import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { getExpense } from "@/actions/expenses";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

function text(message: string, status: number): Response {
  return new Response(message, {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8", ...NO_STORE },
  });
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { userId } = await auth();
  if (!userId) return text("Not signed in", 401);

  try {
    const { id } = await context.params;
    const expense = await getExpense(id);
    if (!expense.ok) {
      if (expense.error === "Not signed in") return text(expense.error, 401);
      if (expense.error === "Expense not found") return text("Receipt not found", 404);
      return text(expense.error, 400);
    }
    const path = expense.data.receipt_path;
    if (!path) return text("Receipt not found", 404);

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.storage.from("receipts").createSignedUrl(path, 60);
    if (error || !data?.signedUrl) {
      if (error) console.error("[api/expenses/receipt]", error);
      return text("Receipt not found", 404);
    }

    return NextResponse.redirect(data.signedUrl, { status: 302, headers: NO_STORE });
  } catch (error) {
    console.error("[api/expenses/receipt]", error);
    return text("Something went wrong. Please try again.", 500);
  }
}
