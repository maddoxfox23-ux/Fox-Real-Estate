"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/ui/form-field";
import { FormErrorBanner } from "@/components/layout/form-kit";
import type { ActionResult } from "@/lib/validations/result";

export type ListingPhoto = {
  id: string;
  url: string;
  altText: string | null;
  sortOrder: number;
  storagePath: string;
};

const MAX_BYTES = 5 * 1024 * 1024;
const TYPES = ["image/jpeg", "image/png", "image/webp"];

type Props = {
  propertyId: string;
  photos: ListingPhoto[];
  upload: (propertyId: string, formData: FormData) => Promise<ActionResult<unknown>>;
  remove: (photoId: string) => Promise<ActionResult<unknown>>;
  update: (photoId: string, input: { altText?: string; sortOrder?: number }) => Promise<ActionResult<unknown>>;
  reorder: (propertyId: string, orderedIds: string[]) => Promise<ActionResult<unknown>>;
};

export function PhotoManager({ propertyId, photos, upload, remove, update, reorder }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | undefined>();
  const [altText, setAltText] = useState("");
  const [uploading, setUploading] = useState(false);
  const [inputKey, setInputKey] = useState(0);
  const [toDelete, setToDelete] = useState<ListingPhoto | null>(null);
  const [alts, setAlts] = useState<Record<string, string>>({});

  const sorted = [...photos].sort((a, b) => a.sortOrder - b.sortOrder);

  useEffect(() => {
    if (!file) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const run = (task: () => Promise<ActionResult<unknown>>, success: string) => {
    setError(null);
    startTransition(async () => {
      const result = await task();
      if (!result.ok) {
        setError(result.error);
        return;
      }
      toast.success(success);
      router.refresh();
    });
  };

  const onPick = (picked: File | null) => {
    setFileError(undefined);
    if (!picked) {
      setFile(null);
      return;
    }
    if (!TYPES.includes(picked.type)) {
      setFile(null);
      setFileError("Photos must be JPEG, PNG or WebP");
      return;
    }
    if (picked.size > MAX_BYTES) {
      setFile(null);
      setFileError("Photos must be 5 MB or smaller");
      return;
    }
    setFile(picked);
  };

  const onUpload = async () => {
    if (!file) {
      setFileError("Choose a photo first");
      return;
    }
    setError(null);
    setUploading(true);
    const formData = new FormData();
    formData.append("file", file);
    if (altText.trim()) formData.append("altText", altText.trim());
    const result = await upload(propertyId, formData);
    setUploading(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    toast.success("Photo added");
    setFile(null);
    setAltText("");
    setInputKey((k) => k + 1);
    router.refresh();
  };

  const move = (index: number, delta: -1 | 1) => {
    const ids = sorted.map((p) => p.id);
    const target = index + delta;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target], ids[index]];
    run(() => reorder(propertyId, ids), "Order updated");
  };

  const busy = pending || uploading;

  return (
    <section aria-labelledby="photos-heading" className="grid max-w-2xl gap-5 rounded-xl border bg-card p-4 shadow-sm sm:p-5">
      <div className="grid gap-1">
        <h2 id="photos-heading" className="text-base font-semibold tracking-tight">
          Photos
        </h2>
        <p className="text-sm text-muted-foreground">
          JPEG, PNG or WebP, up to 5 MB each. The first photo is the cover. Add at least one before publishing.
        </p>
      </div>

      {error ? <FormErrorBanner message={error} /> : null}

      <div className="grid gap-3 rounded-lg border border-dashed p-3">
        <FormField id="photo-file" label="Add a photo" error={fileError}>
          <Input
            key={inputKey}
            id="photo-file"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(e) => onPick(e.target.files?.[0] ?? null)}
            aria-invalid={fileError ? true : undefined}
            aria-describedby={fileError ? "photo-file-error" : undefined}
          />
        </FormField>
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={preview} alt="Preview of the selected photo" className="max-h-48 w-fit max-w-full rounded-lg object-cover" />
        ) : null}
        <FormField id="photo-alt" label="Description for screen readers (optional)">
          <Input id="photo-alt" value={altText} onChange={(e) => setAltText(e.target.value)} maxLength={200} />
        </FormField>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" onClick={onUpload} disabled={busy || !file}>
            {uploading ? "Uploading..." : "Upload photo"}
          </Button>
          <p role="status" className="text-sm text-muted-foreground">
            {uploading ? "Uploading, please wait..." : ""}
          </p>
        </div>
      </div>

      {sorted.length === 0 ? (
        <p className="text-sm text-muted-foreground">No photos yet.</p>
      ) : (
        <ul className="grid gap-3">
          {sorted.map((photo, index) => {
            const altValue = alts[photo.id] ?? photo.altText ?? "";
            const label = `photo ${index + 1}`;
            return (
              <li key={photo.id} className="grid gap-3 rounded-lg border p-3 sm:grid-cols-[8rem_1fr]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={photo.url}
                  alt={photo.altText ?? `Listing ${label}`}
                  loading="lazy"
                  decoding="async"
                  className="aspect-[4/3] w-full rounded-md object-cover sm:w-32"
                />
                <div className="grid min-w-0 gap-2">
                  <p className="text-sm font-medium">
                    Photo {index + 1} of {sorted.length}
                    {index === 0 ? " (cover)" : ""}
                  </p>
                  <FormField id={`alt-${photo.id}`} label={`Description for ${label}`}>
                    <Input
                      id={`alt-${photo.id}`}
                      value={altValue}
                      onChange={(e) => setAlts((prev) => ({ ...prev, [photo.id]: e.target.value }))}
                      maxLength={200}
                    />
                  </FormField>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busy || altValue === (photo.altText ?? "")}
                      onClick={() => run(() => update(photo.id, { altText: altValue.trim() }), "Description saved")}
                      aria-label={`Save description for ${label}`}
                    >
                      Save description
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busy || index === 0}
                      onClick={() => move(index, -1)}
                      aria-label={`Move ${label} up`}
                    >
                      <ArrowUp aria-hidden="true" />
                      Up
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busy || index === sorted.length - 1}
                      onClick={() => move(index, 1)}
                      aria-label={`Move ${label} down`}
                    >
                      <ArrowDown aria-hidden="true" />
                      Down
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="destructive"
                      disabled={busy}
                      onClick={() => setToDelete(photo)}
                      aria-label={`Delete ${label}`}
                    >
                      Delete
                    </Button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <Dialog open={toDelete !== null} onOpenChange={(open) => (open ? undefined : setToDelete(null))}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete this photo?</DialogTitle>
            <DialogDescription>The photo will be removed from your listing. This cannot be undone.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
            <Button
              variant="destructive"
              disabled={busy}
              onClick={() => {
                const target = toDelete;
                setToDelete(null);
                if (target) run(() => remove(target.id), "Photo deleted");
              }}
            >
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
