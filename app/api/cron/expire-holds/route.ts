import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { recordJobRun } from "@/lib/auth/job-runs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function sha256(value: string): Buffer {
  return createHash("sha256").update(value).digest();
}

export async function GET(req: Request): Promise<NextResponse> {
  const secret = process.env.CRON_SECRET;
  const header = req.headers.get("authorization") ?? "";
  // Hash both sides so the comparison is constant-time and length-independent.
  const authorized = !!secret && timingSafeEqual(sha256(header), sha256(`Bearer ${secret}`));
  if (!authorized) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const startedAt = new Date();
  try {
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin.rpc("expire_stale_holds");
    if (error) {
      console.error("[cron expire-holds]", error);
      await recordJobRun("expire-holds", startedAt, { ok: false, error: "expire_stale_holds failed" });
      return NextResponse.json({ error: "Something went wrong" }, { status: 500 });
    }
    const expired = Number(data ?? 0);
    await recordJobRun("expire-holds", startedAt, { ok: true, summary: { expired } });
    return NextResponse.json({ expired }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[cron expire-holds]", error);
    await recordJobRun("expire-holds", startedAt, { ok: false, error: "Unexpected error" });
    return NextResponse.json({ error: "Something went wrong" }, { status: 500 });
  }
}
