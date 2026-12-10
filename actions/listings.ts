"use server";

import { auth } from "@clerk/nextjs/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getCurrentAccount } from "@/actions/accounts";
import {
  LISTING_PHOTO_ALLOWED_TYPES,
  checkListingPhoto,
  listingFormSchema,
  photoUpdateSchema,
  type OwnerListing,
  type OwnerListingPhoto,
  type PhotoUpdateInput,
} from "@/lib/validations/listing";
import { planLimitMessage } from "@/lib/validations/billing";
import { fieldErrorsFromIssues } from "@/lib/validations/money";
import type { ActionResult } from "@/lib/validations/result";
import type { Tables } from "@/src/types/supabase";

type DbError = { code?: string; message?: string };
type SupabaseClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;
type PhotoType = (typeof LISTING_PHOTO_ALLOWED_TYPES)[number];
type PropertyRow = Tables<"properties">;
type PhotoRow = Tables<"property_photos">;

const GENERIC_ERROR = "Something went wrong. Please try again.";
const NOT_FOUND = "Property not found";
const PHOTO_NOT_FOUND = "Photo not found";
const FIX_FIELDS = "Please fix the highlighted fields";
const SLUG_TAKEN = "That web address is already taken";
const UPLOAD_FAILED = "We couldn't upload the photo. Please try again.";
const BUCKET = "listing-photos";
const SIGNED_URL_SECONDS = 3600;

const EXTENSIONS: Record<PhotoType, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

const idSchema = z.uuid();

function friendlyError(context: string, error: DbError): string {
  console.error(`[actions/listings:${context}]`, error);
  const limit = planLimitMessage(error);
  if (limit) return limit;
  if (error.code === "42501") return "You don't have permission to do that";
  return GENERIC_ERROR;
}

function revalidateListing(propertyId: string, slug: string | null): void {
  revalidatePath(`/properties/${propertyId}/listing`);
  revalidatePath("/stays");
  if (slug) revalidatePath(`/stays/${slug}`);
}

function hhmm(value: string): string {
  return value.slice(0, 5);
}

async function loadProperty(
  supabase: SupabaseClient,
  accountId: string,
  propertyId: string,
): Promise<{ row: PropertyRow | null; error: DbError | null }> {
  const { data, error } = await supabase
    .from("properties")
    .select()
    .eq("id", propertyId)
    .eq("account_id", accountId)
    .maybeSingle();
  return { row: data ?? null, error };
}

async function signPhotos(supabase: SupabaseClient, rows: PhotoRow[]): Promise<OwnerListingPhoto[]> {
  const urls = new Map<string, string>();
  if (rows.length > 0) {
    const { data, error } = await supabase.storage
      .from(BUCKET)
      .createSignedUrls(
        rows.map((r) => r.storage_path),
        SIGNED_URL_SECONDS,
      );
    if (error) console.error("[actions/listings:signPhotos]", error);
    else for (const item of data) if (item.path && item.signedUrl && !item.error) urls.set(item.path, item.signedUrl);
  }
  return rows.map((r) => ({
    id: r.id,
    url: urls.get(r.storage_path) ?? "",
    altText: r.alt_text,
    sortOrder: r.sort_order,
    storagePath: r.storage_path,
  }));
}

export async function getListing(propertyId: string): Promise<ActionResult<OwnerListing>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };
  if (!idSchema.safeParse(propertyId).success) return { ok: false, error: NOT_FOUND };

  try {
    const current = await getCurrentAccount();
    if (!current.ok) return current;

    const supabase = await createSupabaseServerClient();
    const { row, error } = await loadProperty(supabase, current.data.id, propertyId);
    if (error) return { ok: false, error: friendlyError("getListing", error) };
    if (!row) return { ok: false, error: NOT_FOUND };

    const { data: photoRows, error: photoError } = await supabase
      .from("property_photos")
      .select()
      .eq("property_id", propertyId)
      .eq("account_id", current.data.id)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true });
    if (photoError) return { ok: false, error: friendlyError("getListing:photos", photoError) };

    return {
      ok: true,
      data: {
        propertyId: row.id,
        propertyName: row.name,
        propertyType: row.property_type,
        slug: row.slug,
        title: row.title,
        description: row.description,
        nightlyRate: row.nightly_rate_cents === null ? 0 : Number(row.nightly_rate_cents) / 100,
        cleaningFee: Number(row.cleaning_fee_cents) / 100,
        maxGuests: row.max_guests === null ? null : Number(row.max_guests),
        checkInTime: hhmm(row.check_in_time),
        checkOutTime: hhmm(row.check_out_time),
        taxPercent: Number(row.tax_percent),
        isPublished: row.is_published,
        photos: await signPhotos(supabase, photoRows ?? []),
      },
    };
  } catch (error) {
    console.error("[actions/listings:getListing]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

function formDataToObject(input: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of input.entries()) {
    if (typeof value === "string") out[key] = value;
  }
  return out;
}

export async function saveListing(
  propertyId: string,
  input: unknown,
): Promise<ActionResult<{ slug: string }>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };
  if (!idSchema.safeParse(propertyId).success) return { ok: false, error: NOT_FOUND };

  const raw = input instanceof FormData ? formDataToObject(input) : input;
  const parsed = listingFormSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: FIX_FIELDS, fieldErrors: fieldErrorsFromIssues(parsed.error.issues) };
  }
  const v = parsed.data;

  try {
    const current = await getCurrentAccount();
    if (!current.ok) return current;

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("properties")
      .update({
        slug: v.slug,
        title: v.title,
        description: v.description,
        nightly_rate_cents: v.nightlyRate,
        cleaning_fee_cents: v.cleaningFee,
        max_guests: v.maxGuests,
        check_in_time: v.checkInTime,
        check_out_time: v.checkOutTime,
        tax_percent: v.taxPercent,
      })
      .eq("id", propertyId)
      .eq("account_id", current.data.id)
      .select("slug")
      .maybeSingle();
    if (error) {
      if (error.code === "23505") {
        console.error("[actions/listings:saveListing]", error);
        return { ok: false, error: SLUG_TAKEN, fieldErrors: { slug: [SLUG_TAKEN] } };
      }
      if (error.code === "23514") {
        console.error("[actions/listings:saveListing]", error);
        return { ok: false, error: FIX_FIELDS };
      }
      return { ok: false, error: friendlyError("saveListing", error) };
    }
    if (!data || !data.slug) return { ok: false, error: NOT_FOUND };

    revalidateListing(propertyId, data.slug);
    return { ok: true, data: { slug: data.slug } };
  } catch (error) {
    console.error("[actions/listings:saveListing]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

export async function setPublished(
  propertyId: string,
  published: boolean,
): Promise<ActionResult<null>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };
  if (!idSchema.safeParse(propertyId).success || typeof published !== "boolean") {
    return { ok: false, error: NOT_FOUND };
  }

  try {
    const current = await getCurrentAccount();
    if (!current.ok) return current;

    const supabase = await createSupabaseServerClient();
    const { row, error: loadError } = await loadProperty(supabase, current.data.id, propertyId);
    if (loadError) return { ok: false, error: friendlyError("setPublished", loadError) };
    if (!row) return { ok: false, error: NOT_FOUND };

    if (published) {
      if (row.property_type !== "short_term_rental") {
        return { ok: false, error: "Only short-term rentals can be published" };
      }
      const missing: string[] = [];
      if (!row.slug) missing.push("web address");
      if (!row.title) missing.push("title");
      if (row.nightly_rate_cents === null) missing.push("nightly rate");
      if (row.max_guests === null) missing.push("maximum guests");
      if (missing.length > 0) {
        return { ok: false, error: `Fill in these before publishing: ${missing.join(", ")}.` };
      }
    }

    const { data, error } = await supabase
      .from("properties")
      .update({ is_published: published })
      .eq("id", propertyId)
      .eq("account_id", current.data.id)
      .select("id")
      .maybeSingle();
    if (error) {
      if (error.code === "23514") {
        console.error("[actions/listings:setPublished]", error);
        return {
          ok: false,
          error:
            "This property can't be published yet. It must be a short-term rental with a web address, title, nightly rate and maximum guests.",
        };
      }
      return { ok: false, error: friendlyError("setPublished", error) };
    }
    if (!data) return { ok: false, error: NOT_FOUND };

    revalidateListing(propertyId, row.slug);
    return { ok: true, data: null };
  } catch (error) {
    console.error("[actions/listings:setPublished]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

function detectImageType(bytes: Uint8Array): PhotoType | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length >= 8 && png.every((b, i) => bytes[i] === b)) return "image/png";
  if (
    bytes.length >= 12 &&
    String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.slice(8, 12)) === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

async function removeObject(context: string, supabase: SupabaseClient, path: string): Promise<boolean> {
  const { error } = await supabase.storage.from(BUCKET).remove([path]);
  if (error) {
    console.error(`[actions/listings:${context}] photo cleanup failed`, error);
    return false;
  }
  return true;
}

export async function uploadListingPhoto(
  propertyId: string,
  formData: FormData,
): Promise<ActionResult<OwnerListingPhoto>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };
  if (!idSchema.safeParse(propertyId).success) return { ok: false, error: NOT_FOUND };

  const file = formData.get("file");
  if (!(file instanceof File)) return { ok: false, error: "Choose a file" };
  const fileError = checkListingPhoto(file);
  if (fileError) return { ok: false, error: fileError };

  const altRaw = formData.get("altText");
  const altParsed = photoUpdateSchema.shape.altText.safeParse(typeof altRaw === "string" ? altRaw : null);
  if (!altParsed.success) {
    return {
      ok: false,
      error: FIX_FIELDS,
      fieldErrors: { altText: ["Must be 300 characters or fewer"] },
    };
  }
  const altText = altParsed.data ?? null;

  try {
    const current = await getCurrentAccount();
    if (!current.ok) return current;

    const supabase = await createSupabaseServerClient();
    const { row, error: loadError } = await loadProperty(supabase, current.data.id, propertyId);
    if (loadError) return { ok: false, error: friendlyError("uploadListingPhoto", loadError) };
    if (!row) return { ok: false, error: NOT_FOUND };

    const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    const detected = detectImageType(head);
    if (!detected || detected !== file.type) {
      return { ok: false, error: "The file does not look like a valid JPG, PNG or WEBP image" };
    }

    const path = `${current.data.id}/${propertyId}/${crypto.randomUUID()}.${EXTENSIONS[detected]}`;
    const { error: uploadError } = await supabase.storage
      .from(BUCKET)
      .upload(path, file, { contentType: detected, upsert: false });
    if (uploadError) {
      console.error("[actions/listings:uploadListingPhoto] upload", uploadError);
      return { ok: false, error: UPLOAD_FAILED };
    }

    const { data: last } = await supabase
      .from("property_photos")
      .select("sort_order")
      .eq("property_id", propertyId)
      .eq("account_id", current.data.id)
      .order("sort_order", { ascending: false })
      .limit(1)
      .maybeSingle();
    const sortOrder = last ? last.sort_order + 1 : 0;

    const { data: inserted, error: insertError } = await supabase
      .from("property_photos")
      .insert({
        account_id: current.data.id,
        property_id: propertyId,
        storage_path: path,
        sort_order: sortOrder,
        alt_text: altText,
        created_by: userId,
      })
      .select()
      .single();
    if (insertError || !inserted) {
      console.error("[actions/listings:uploadListingPhoto] insert", insertError);
      await removeObject("uploadListingPhoto", supabase, path);
      return { ok: false, error: UPLOAD_FAILED };
    }

    revalidateListing(propertyId, row.slug);
    const [photo] = await signPhotos(supabase, [inserted]);
    return { ok: true, data: photo };
  } catch (error) {
    console.error("[actions/listings:uploadListingPhoto]", error);
    return { ok: false, error: UPLOAD_FAILED };
  }
}

async function loadPhoto(
  supabase: SupabaseClient,
  accountId: string,
  photoId: string,
): Promise<{ row: PhotoRow | null; error: DbError | null }> {
  const { data, error } = await supabase
    .from("property_photos")
    .select()
    .eq("id", photoId)
    .eq("account_id", accountId)
    .maybeSingle();
  return { row: data ?? null, error };
}

async function slugFor(supabase: SupabaseClient, propertyId: string): Promise<string | null> {
  const { data } = await supabase.from("properties").select("slug").eq("id", propertyId).maybeSingle();
  return data?.slug ?? null;
}

export async function deleteListingPhoto(photoId: string): Promise<ActionResult<null>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };
  if (!idSchema.safeParse(photoId).success) return { ok: false, error: PHOTO_NOT_FOUND };

  try {
    const current = await getCurrentAccount();
    if (!current.ok) return current;

    const supabase = await createSupabaseServerClient();
    const { row, error: loadError } = await loadPhoto(supabase, current.data.id, photoId);
    if (loadError) return { ok: false, error: friendlyError("deleteListingPhoto", loadError) };
    if (!row) return { ok: false, error: PHOTO_NOT_FOUND };

    // Object first: if it fails the row stays and the owner can retry.
    if (!(await removeObject("deleteListingPhoto", supabase, row.storage_path))) {
      return { ok: false, error: "We couldn't delete the photo. Please try again." };
    }
    const { error } = await supabase
      .from("property_photos")
      .delete()
      .eq("id", photoId)
      .eq("account_id", current.data.id);
    if (error) return { ok: false, error: friendlyError("deleteListingPhoto", error) };

    revalidateListing(row.property_id, await slugFor(supabase, row.property_id));
    return { ok: true, data: null };
  } catch (error) {
    console.error("[actions/listings:deleteListingPhoto]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

export async function updateListingPhoto(
  photoId: string,
  input: PhotoUpdateInput,
): Promise<ActionResult<OwnerListingPhoto>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };
  if (!idSchema.safeParse(photoId).success) return { ok: false, error: PHOTO_NOT_FOUND };

  const parsed = photoUpdateSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: FIX_FIELDS, fieldErrors: fieldErrorsFromIssues(parsed.error.issues) };
  }
  const changes: { alt_text?: string | null; sort_order?: number } = {};
  if (parsed.data.altText !== undefined) changes.alt_text = parsed.data.altText;
  if (parsed.data.sortOrder !== undefined) changes.sort_order = parsed.data.sortOrder;

  try {
    const current = await getCurrentAccount();
    if (!current.ok) return current;

    const supabase = await createSupabaseServerClient();
    const { row, error: loadError } = await loadPhoto(supabase, current.data.id, photoId);
    if (loadError) return { ok: false, error: friendlyError("updateListingPhoto", loadError) };
    if (!row) return { ok: false, error: PHOTO_NOT_FOUND };

    let updated = row;
    if (Object.keys(changes).length > 0) {
      const { data, error } = await supabase
        .from("property_photos")
        .update(changes)
        .eq("id", photoId)
        .eq("account_id", current.data.id)
        .select()
        .maybeSingle();
      if (error) return { ok: false, error: friendlyError("updateListingPhoto", error) };
      if (!data) return { ok: false, error: PHOTO_NOT_FOUND };
      updated = data;
    }

    revalidateListing(row.property_id, await slugFor(supabase, row.property_id));
    const [photo] = await signPhotos(supabase, [updated]);
    return { ok: true, data: photo };
  } catch (error) {
    console.error("[actions/listings:updateListingPhoto]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

export async function reorderListingPhotos(
  propertyId: string,
  orderedPhotoIds: string[],
): Promise<ActionResult<null>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };
  if (!idSchema.safeParse(propertyId).success) return { ok: false, error: NOT_FOUND };
  const idsParsed = z.array(z.uuid()).max(200).safeParse(orderedPhotoIds);
  if (!idsParsed.success || new Set(idsParsed.data).size !== idsParsed.data.length) {
    return { ok: false, error: PHOTO_NOT_FOUND };
  }
  const ids = idsParsed.data;

  try {
    const current = await getCurrentAccount();
    if (!current.ok) return current;

    const supabase = await createSupabaseServerClient();
    const { data: existing, error: listError } = await supabase
      .from("property_photos")
      .select("id")
      .eq("property_id", propertyId)
      .eq("account_id", current.data.id);
    if (listError) return { ok: false, error: friendlyError("reorderListingPhotos", listError) };

    const owned = new Set((existing ?? []).map((p) => p.id));
    if (ids.some((id) => !owned.has(id))) return { ok: false, error: PHOTO_NOT_FOUND };

    const results = await Promise.all(
      ids.map((id, index) =>
        supabase
          .from("property_photos")
          .update({ sort_order: index })
          .eq("id", id)
          .eq("account_id", current.data.id),
      ),
    );
    const failed = results.find((r) => r.error);
    if (failed?.error) return { ok: false, error: friendlyError("reorderListingPhotos", failed.error) };

    revalidateListing(propertyId, await slugFor(supabase, propertyId));
    return { ok: true, data: null };
  } catch (error) {
    console.error("[actions/listings:reorderListingPhotos]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}
