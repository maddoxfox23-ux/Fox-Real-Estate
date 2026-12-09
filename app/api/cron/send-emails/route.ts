import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { sendDueEmails } from "@/lib/email/dispatch";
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
    const counts = await sendDueEmails(25);
    await recordJobRun("send-emails", startedAt, {
      ok: true,
      summary: {
        claimed: counts.claimed,
        sent: counts.sent,
        failed: counts.failed,
        skipped: counts.skipped,
      },
    });
    return NextResponse.json(counts, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[cron send-emails]", error);
    await recordJobRun("send-emails", startedAt, { ok: false, error: "send_due_emails failed" });
    return NextResponse.json({ error: "Something went wrong" }, { status: 500 });
  }
}
