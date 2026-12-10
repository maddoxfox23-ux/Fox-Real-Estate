"use server";

import { z } from "zod";
import { createSupabasePublicClient } from "@/lib/supabase/public";
import { isValidIsoDate } from "@/lib/validations/money";
import type {
  CancellationPolicy,
  PublicStay,
  PublicStaySummary,
  UnavailableRange,
} from "@/lib/validations/listing";
import type { ActionResult } from "@/lib/validations/result";

// Public (signed-out) reads. No auth(), no cookies, anon key only.

const GENERIC_ERROR = "Something went wrong. Please try again.";
const BUCKET = "listing-photos";
// Must comfortably exceed the /stays page revalidate window (300 s) so a cached page never holds expired links.
const SIGNED_URL_SECONDS = 6 * 60 * 60;
const MAX_WINDOW_DAYS = 731;

const slugParam = z.string().trim().min(1).max(80).regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);
const photoListSchema = z.array(
  z.object({
    path: z.string(),
    alt_text: z.string().nullable(),
    sort_order: z.number(),
  }),
);

type PublicClient = ReturnType<typeof createSupabasePublicClient>;

async function signPaths(
  supabase: PublicClient,
  paths: string[],
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (paths.length === 0) return out;
  const { data, error } = await supabase.storage
    .from(BUCKET)
    .createSignedUrls(paths, SIGNED_URL_SECONDS);
  if (error) {
    console.error("[actions/public-stays:signPaths]", error);
    return out;
  }
  for (const item of data) {
    if (item.path && item.signedUrl && !item.error) out.set(item.path, item.signedUrl);
  }
  return out;
}

function hhmm(value: string): string {
  return value.slice(0, 5);
}

export async function listStays(): Promise<ActionResult<PublicStaySummary[]>> {
  try {
    const supabase = createSupabasePublicClient();
    const { data, error } = await supabase.rpc("public_list_stays");
    if (error) {
      console.error("[actions/public-stays:listStays]", error);
      return { ok: false, error: GENERIC_ERROR };
    }
    const rows = data ?? [];
    const paths = rows.flatMap((r) => (r.cover_photo_path ? [r.cover_photo_path] : []));
    const urls = await signPaths(supabase, paths);
    return {
      ok: true,
      data: rows.map((r) => ({
        slug: r.slug,
        title: r.title,
        city: r.city,
        state: r.state,
        nightlyRateCents: Number(r.nightly_rate_cents),
        cleaningFeeCents: Number(r.cleaning_fee_cents),
        taxPercent: Number(r.tax_percent),
        maxGuests: Number(r.max_guests),
        coverPhotoUrl: r.cover_photo_path ? (urls.get(r.cover_photo_path) ?? null) : null,
        coverPhotoAlt: r.cover_photo_alt ?? null,
      })),
    };
  } catch (error) {
    console.error("[actions/public-stays:listStays]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

export async function getStay(slug: string): Promise<ActionResult<PublicStay | null>> {
  const parsedSlug = slugParam.safeParse(slug);
  if (!parsedSlug.success) return { ok: true, data: null };

  try {
    const supabase = createSupabasePublicClient();
    const { data, error } = await supabase.rpc("public_get_stay", { p_slug: parsedSlug.data });
    if (error) {
      console.error("[actions/public-stays:getStay]", error);
      return { ok: false, error: GENERIC_ERROR };
    }
    const row = data?.[0];
    if (!row) return { ok: true, data: null };

    const parsedPhotos = photoListSchema.safeParse(row.photos ?? []);
    const photoRows = parsedPhotos.success
      ? [...parsedPhotos.data].sort((a, b) => a.sort_order - b.sort_order)
      : [];
    if (!parsedPhotos.success) console.error("[actions/public-stays:getStay] bad photos", parsedPhotos.error);
    const urls = await signPaths(
      supabase,
      photoRows.map((p) => p.path),
    );
    const photos = photoRows.flatMap((p) => {
      const url = urls.get(p.path);
      return url ? [{ url, altText: p.alt_text }] : [];
    });

    return {
      ok: true,
      data: {
        slug: row.slug,
        title: row.title,
        description: row.description ?? null,
        city: row.city,
        state: row.state,
        nightlyRateCents: Number(row.nightly_rate_cents),
        cleaningFeeCents: Number(row.cleaning_fee_cents),
        taxPercent: Number(row.tax_percent),
        maxGuests: Number(row.max_guests),
        checkInTime: hhmm(row.check_in_time),
        checkOutTime: hhmm(row.check_out_time),
        photos,
      },
    };
  } catch (error) {
    console.error("[actions/public-stays:getStay]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

/** Null when the slug is not a published stay. */
export async function getStayCancellationPolicy(
  slug: string,
): Promise<ActionResult<CancellationPolicy | null>> {
  const parsedSlug = slugParam.safeParse(slug);
  if (!parsedSlug.success) return { ok: true, data: null };

  try {
    const supabase = createSupabasePublicClient();
    const { data, error } = await supabase.rpc("public_stay_cancellation_policy", {
      p_slug: parsedSlug.data,
    });
    if (error) {
      console.error("[actions/public-stays:getStayCancellationPolicy]", error);
      return { ok: false, error: GENERIC_ERROR };
    }
    const row = data?.[0];
    if (!row) return { ok: true, data: null };
    return {
      ok: true,
      data: {
        fullRefundDays: Number(row.full_refund_days),
        partialRefundDays: Number(row.partial_refund_days),
        partialRefundPercent: Number(row.partial_refund_percent),
      },
    };
  } catch (error) {
    console.error("[actions/public-stays:getStayCancellationPolicy]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

function daysBetween(from: string, to: string): number {
  return (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000;
}

export async function getStayUnavailableDates(
  slug: string,
  from: string,
  to: string,
): Promise<ActionResult<UnavailableRange[]>> {
  const parsedSlug = slugParam.safeParse(slug);
  if (!parsedSlug.success) return { ok: true, data: [] };
  if (typeof from !== "string" || typeof to !== "string" || !isValidIsoDate(from) || !isValidIsoDate(to)) {
    return { ok: false, error: "Enter valid dates" };
  }
  const days = daysBetween(from, to);
  if (days <= 0) return { ok: false, error: "The end date must be after the start date" };
  if (days > MAX_WINDOW_DAYS) return { ok: false, error: "Choose a shorter date range (2 years at most)" };

  try {
    const supabase = createSupabasePublicClient();
    const { data, error } = await supabase.rpc("public_stay_unavailable_dates", {
      p_slug: parsedSlug.data,
      p_from: from,
      p_to: to,
    });
    if (error) {
      console.error("[actions/public-stays:getStayUnavailableDates]", error);
      return { ok: false, error: GENERIC_ERROR };
    }
    return {
      ok: true,
      data: (data ?? []).map((r) => ({ checkIn: r.check_in, checkOut: r.check_out })),
    };
  } catch (error) {
    console.error("[actions/public-stays:getStayUnavailableDates]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}
