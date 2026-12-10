import "server-only";

export type SendEmailInput = {
  to: string;
  subject: string;
  html: string;
  text: string;
  idempotencyKey: string;
};

export type SendEmailResult = { ok: true; id: string } | { ok: false; error: string };

export function isEmailConfigured(): boolean {
  return !!process.env.RESEND_API_KEY && !!process.env.EMAIL_FROM;
}

/** Optional address that guests' replies go to. */
export function emailReplyTo(): string | undefined {
  return process.env.EMAIL_REPLY_TO?.trim() || undefined;
}

/** Sends one email through Resend's HTTP API. Never throws; error text is short and holds no secrets or addresses. */
export async function sendEmail(input: SendEmailInput): Promise<SendEmailResult> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!apiKey) return { ok: false, error: "Email is not configured: RESEND_API_KEY is missing" };
  if (!from) return { ok: false, error: "Email is not configured: EMAIL_FROM is missing" };

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": input.idempotencyKey,
      },
      body: JSON.stringify({
        from,
        to: [input.to],
        // Left out of the JSON when unset.
        reply_to: emailReplyTo(),
        subject: input.subject,
        html: input.html,
        text: input.text,
      }),
      signal: AbortSignal.timeout(15_000),
    });

    if (!res.ok) {
      let name = "";
      try {
        const body: unknown = await res.json();
        if (body && typeof body === "object" && "name" in body && typeof body.name === "string") {
          name = body.name.slice(0, 60);
        }
      } catch {
        // Non-JSON error body: status alone is enough.
      }
      return { ok: false, error: `Resend returned status ${res.status}${name ? ` (${name})` : ""}` };
    }

    const body: unknown = await res.json();
    if (body && typeof body === "object" && "id" in body && typeof body.id === "string") {
      return { ok: true, id: body.id };
    }
    return { ok: false, error: "Resend response had no message id" };
  } catch (error) {
    const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
    return { ok: false, error: timedOut ? "Resend request timed out" : "Could not reach Resend" };
  }
}
