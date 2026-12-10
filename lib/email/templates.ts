import "server-only";
import { emailReplyTo } from "@/lib/email/resend";
import { formatCents } from "@/lib/format";
import { describeCancellationPolicy } from "@/lib/validations/cancellation-text";
import type { Database } from "@/src/types/supabase";

export type DueEmailRow = Database["public"]["Functions"]["claim_due_emails"]["Returns"][number];
export type RenderedEmail = { to: string; subject: string; html: string; text: string };

type Block =
  | { kind: "p"; text: string }
  | { kind: "h"; text: string }
  | { kind: "rows"; rows: ReadonlyArray<readonly [string, string]> }
  // Owner-written text: already substituted; shown with line breaks.
  | { kind: "custom"; htmlText: string; plainText: string };

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function oneLine(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function formatDay(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return iso;
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", {
    timeZone: "UTC",
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/** "15:00:00" -> "3:00 PM". */
function formatTime(value: string): string {
  const [h, min] = value.split(":").map(Number);
  if (h === undefined || min === undefined || Number.isNaN(h) || Number.isNaN(min)) return value;
  const suffix = h >= 12 ? "PM" : "AM";
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(min).padStart(2, "0")} ${suffix}`;
}

function placeholderValues(row: DueEmailRow): Record<string, string> {
  return {
    guest_first_name: row.guest_first_name,
    property_title: row.property_title ?? "your stay",
    check_in: formatDay(row.check_in),
    check_out: formatDay(row.check_out),
    check_in_time: formatTime(row.check_in_time),
    check_out_time: formatTime(row.check_out_time),
    nights: String(Number(row.nights)),
    total: formatCents(Number(row.total_cents)),
  };
}

/** Substitutes only the known placeholders; unknown ones stay as typed. */
function substitute(template: string, values: Record<string, string>, escape: boolean): string {
  const source = escape ? escapeHtml(template) : template;
  return source.replace(/\{\{(\w+)\}\}/g, (whole, key: string) => {
    if (!Object.prototype.hasOwnProperty.call(values, key)) return whole;
    const value = values[key];
    if (value === undefined) return whole;
    return escape ? escapeHtml(value) : value;
  });
}

function customBlock(template: string, values: Record<string, string>): Block {
  const normalized = template.replace(/\r\n?/g, "\n");
  return {
    kind: "custom",
    htmlText: substitute(normalized, values, true).replace(/\n/g, "<br>"),
    plainText: substitute(normalized, values, false),
  };
}

function policyBlock(row: DueEmailRow): Block {
  const text = describeCancellationPolicy({
    fullRefundDays: Number(row.full_refund_days),
    partialRefundDays: Number(row.partial_refund_days),
    partialRefundPercent: Number(row.partial_refund_percent),
  });
  return { kind: "p", text: `Cancellation policy: ${text}` };
}

function addressLine(row: DueEmailRow): string {
  const street = [row.address_line1, row.address_line2].filter((s): s is string => !!s && s.trim() !== "").join(", ");
  const place = `${row.city}, ${row.state} ${row.postal_code}`.trim();
  return [street, place].filter((s) => s !== "").join(", ");
}

function staySummary(row: DueEmailRow): Block {
  return {
    kind: "rows",
    rows: [
      ["Property", row.property_title ?? "Your stay"],
      ["Address", addressLine(row)],
      ["Check-in", `${formatDay(row.check_in)}, from ${formatTime(row.check_in_time)}`],
      ["Check-out", `${formatDay(row.check_out)}, by ${formatTime(row.check_out_time)}`],
      ["Nights", String(Number(row.nights))],
      ["Guests", String(Number(row.guests))],
    ],
  };
}

function priceRows(row: DueEmailRow): Block {
  const nights = Number(row.nights);
  const rate = Number(row.nightly_rate_cents);
  const cleaning = Number(row.cleaning_fee_cents);
  const tax = Number(row.tax_cents);
  const rows: Array<readonly [string, string]> = [
    [`${formatCents(rate)} x ${nights} ${nights === 1 ? "night" : "nights"}`, formatCents(rate * nights)],
  ];
  if (cleaning > 0) rows.push(["Cleaning fee", formatCents(cleaning)]);
  if (tax > 0) rows.push(["Taxes", formatCents(tax)]);
  rows.push(["Total", formatCents(Number(row.total_cents))]);
  return { kind: "rows", rows };
}

function buildBlocks(row: DueEmailRow): { subject: string; blocks: Block[]; preheader: string } {
  const values = placeholderValues(row);
  const title = oneLine(row.property_title ?? "your stay");
  const override = row.template_text && row.template_text.trim() !== "" ? row.template_text : null;
  const hello: Block = { kind: "p", text: `Hi ${row.guest_first_name},` };
  const intro = (defaultBlocks: Block[]): Block[] =>
    override ? [customBlock(override, values)] : [hello, ...defaultBlocks];

  switch (row.email_type) {
    case "confirmation": {
      const instructions = row.checkin_instructions?.trim()
        ? ([{ kind: "h", text: "Check-in instructions" }, { kind: "custom", htmlText: escapeHtml(row.checkin_instructions.trim()).replace(/\r?\n/g, "<br>"), plainText: row.checkin_instructions.trim() }] as Block[])
        : ([{ kind: "p", text: "We will send you the check-in instructions before your arrival." }] as Block[]);
      return {
        subject: `Booking confirmed: ${title}`,
        preheader: `Your stay is confirmed for ${formatDay(row.check_in)}.`,
        blocks: [
          ...intro([{ kind: "p", text: `Thank you for booking. Your stay at ${title} is confirmed.` }]),
          { kind: "h", text: "Your stay" },
          staySummary(row),
          { kind: "h", text: "Price" },
          priceRows(row),
          policyBlock(row),
          ...instructions,
          {
            kind: "p",
            text: emailReplyTo()
              ? "If you have questions, just reply to this email."
              : "If you have questions, contact your host.",
          },
        ],
      };
    }
    case "pre_arrival":
      return {
        subject: `Your stay at ${title} is coming up`,
        preheader: `Check-in is ${formatDay(row.check_in)}.`,
        blocks: [
          ...intro([{ kind: "p", text: `Your stay at ${title} is coming up soon. We are looking forward to hosting you.` }]),
          { kind: "h", text: "Your stay" },
          staySummary(row),
        ],
      };
    case "checkin_instructions": {
      const text = row.checkin_instructions?.trim();
      return {
        subject: `Check-in instructions for ${title}`,
        preheader: `How to check in on ${formatDay(row.check_in)}.`,
        blocks: [
          ...intro([
            { kind: "p", text: `Here is what you need to check in at ${title}.` },
            ...(text
              ? ([{ kind: "custom", htmlText: escapeHtml(text).replace(/\r?\n/g, "<br>"), plainText: text }] as Block[])
              : ([{ kind: "p", text: "Check-in is from " + formatTime(row.check_in_time) + ". " + (emailReplyTo() ? "Reply to this email" : "Contact your host") + " if you need anything." }] as Block[])),
          ]),
          { kind: "h", text: "Your stay" },
          staySummary(row),
        ],
      };
    }
    case "thank_you":
      return {
        subject: `Thank you for staying at ${title}`,
        preheader: "Thank you for staying with us.",
        blocks: intro([
          { kind: "p", text: `Thank you for staying at ${title}. We hope you had a wonderful time and would be glad to host you again.` },
        ]),
      };
    case "cancellation": {
      const refund = Number(row.refunded_cents);
      const refundText =
        refund > 0
          ? `A refund of ${formatCents(refund)} has been issued to your original payment method. It can take 5 to 10 business days to appear.`
          : "No refund applies to this cancellation.";
      return {
        subject: `Your booking at ${title} was cancelled`,
        preheader: refund > 0 ? `Refund: ${formatCents(refund)}` : "Your booking was cancelled.",
        blocks: [
          ...intro([
            { kind: "p", text: `Your booking at ${title} for ${formatDay(row.check_in)} to ${formatDay(row.check_out)} has been cancelled.` },
          ]),
          { kind: "h", text: "Refund" },
          { kind: "p", text: refundText },
          policyBlock(row),
        ],
      };
    }
    case "owner_new_booking":
      return {
        subject: `New booking: ${title}, ${formatDay(row.check_in)}`,
        preheader: `${row.guest_name} booked ${title}.`,
        blocks: [
          { kind: "p", text: `You have a new online booking for ${title}.` },
          {
            kind: "rows",
            rows: [
              ["Guest", oneLine(row.guest_name)],
              ["Guest email", row.guest_email ?? "Not provided"],
              ["Check-in", formatDay(row.check_in)],
              ["Check-out", formatDay(row.check_out)],
              ["Nights", String(Number(row.nights))],
              ["Guests", String(Number(row.guests))],
              ["Total", formatCents(Number(row.total_cents))],
              ["Paid", formatCents(Number(row.paid_cents))],
            ],
          },
        ],
      };
  }
}

const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

function blockHtml(block: Block): string {
  switch (block.kind) {
    case "p":
      return `<p style="margin:0 0 16px;font-size:16px;line-height:24px;color:#1f2937;">${escapeHtml(block.text)}</p>`;
    case "h":
      return `<h2 style="margin:24px 0 8px;font-size:16px;line-height:24px;color:#111827;">${escapeHtml(block.text)}</h2>`;
    case "custom":
      return `<p style="margin:0 0 16px;font-size:16px;line-height:24px;color:#1f2937;">${block.htmlText}</p>`;
    case "rows": {
      const rows = block.rows
        .map(
          ([label, value]) =>
            `<tr><td style="padding:6px 12px 6px 0;font-size:15px;line-height:22px;color:#6b7280;vertical-align:top;">${escapeHtml(label)}</td>` +
            `<td style="padding:6px 0;font-size:15px;line-height:22px;color:#111827;text-align:right;vertical-align:top;">${escapeHtml(value)}</td></tr>`,
        )
        .join("");
      return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 16px;border-collapse:collapse;border-top:1px solid #e5e7eb;border-bottom:1px solid #e5e7eb;">${rows}</table>`;
    }
  }
}

function blockText(block: Block): string {
  switch (block.kind) {
    case "p":
      return block.text;
    case "h":
      return `${block.text.toUpperCase()}`;
    case "custom":
      return block.plainText;
    case "rows":
      return block.rows.map(([label, value]) => `${label}: ${value}`).join("\n");
  }
}

export function renderEmail(row: DueEmailRow): RenderedEmail {
  const { subject, blocks, preheader } = buildBlocks(row);
  const safeSubject = oneLine(subject);

  const html =
    `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width, initial-scale=1">` +
    `<title>${escapeHtml(safeSubject)}</title></head>` +
    `<body style="margin:0;padding:0;background:#f3f4f6;font-family:${FONT};">` +
    `<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(preheader)}</div>` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f6;"><tr><td align="center" style="padding:16px;">` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:8px;">` +
    `<tr><td style="padding:24px;font-family:${FONT};">${blocks.map(blockHtml).join("")}</td></tr>` +
    `</table></td></tr></table></body></html>`;

  const text = blocks.map(blockText).join("\n\n");

  return { to: row.to_email ?? "", subject: safeSubject, html, text };
}
