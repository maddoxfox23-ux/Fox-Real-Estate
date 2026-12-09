import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function sha256(value: string): Buffer {
  return createHash("sha256").update(value).digest();
}

export async function GET(req: Request): Promise<NextResponse> {
  const secret = process.env.CRON_SECRET;
  const header = req.headers.get("authorization") ?? "";
  const authorized = !!secret && timingSafeEqual(sha256(header), sha256(`Bearer ${secret}`));
  if (!authorized) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const admin = createSupabaseAdminClient();

    const { data: expired, error: expireError } = await admin.rpc("expire_stale_holds");
    if (expireError) console.error("[cron maintenance] expire_stale_holds", expireError);

    const { data: anonymized, error: anonymizeError } = await admin.rpc("anonymize_old_guest_data", {
      p_months: null,
    });
    if (anonymizeError) console.error("[cron maintenance] anonymize_old_guest_data", anonymizeError);

    if (expireError && anonymizeError) {
      return NextResponse.json({ error: "Something went wrong" }, { status: 500 });
    }
    return NextResponse.json(
      {
        expired: expireError ? null : Number(expired ?? 0),
        anonymized: anonymizeError ? null : Number(anonymized ?? 0),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("[cron maintenance]", error);
    return NextResponse.json({ error: "Something went wrong" }, { status: 500 });
  }
}
