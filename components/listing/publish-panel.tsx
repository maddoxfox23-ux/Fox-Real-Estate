"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { FormErrorBanner } from "@/components/layout/form-kit";
import { TONE_BADGE } from "@/components/dashboard/stat-card";
import { cn } from "@/lib/utils";
import type { ActionResult } from "@/lib/validations/result";

type Props = {
  propertyId: string;
  isPublished: boolean;
  slug: string;
  title: string;
  description: string;
  nightlyRate: number;
  maxGuests: number;
  checkInTime: string;
  checkOutTime: string;
  photoCount: number;
  setPublished: (propertyId: string, published: boolean) => Promise<ActionResult<unknown>>;
};

export function PublishPanel(props: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const missing: string[] = [];
  if (!props.title.trim()) missing.push("Title");
  if (!props.slug.trim()) missing.push("Web address ending");
  if (!props.description.trim()) missing.push("Description");
  if (!(props.nightlyRate > 0)) missing.push("Nightly rate");
  if (!(props.maxGuests >= 1)) missing.push("Maximum guests");
  if (!props.checkInTime) missing.push("Check-in time");
  if (!props.checkOutTime) missing.push("Check-out time");
  if (props.photoCount < 1) missing.push("At least one photo");

  const toggle = () => {
    setError(null);
    const next = !props.isPublished;
    startTransition(async () => {
      const result = await props.setPublished(props.propertyId, next);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      toast.success(next ? "Listing published" : "Listing unpublished");
      router.refresh();
    });
  };

  const blocked = !props.isPublished && missing.length > 0;

  return (
    <section aria-labelledby="publish-heading" className="grid max-w-2xl gap-3 rounded-xl border bg-card p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="publish-heading" className="text-base font-semibold tracking-tight">
          Visibility
        </h2>
        <Badge className={cn(props.isPublished ? TONE_BADGE.success : "")} variant={props.isPublished ? "default" : "secondary"}>
          {props.isPublished ? "Published" : "Not published"}
        </Badge>
      </div>
      <p className="text-sm text-muted-foreground">
        {props.isPublished
          ? "Anyone with the link can see this listing."
          : "Nothing is public until you publish. Unpublishing hides the listing again."}
      </p>

      {blocked ? (
        <div className="text-sm">
          <p className="font-medium">Before you can publish, save these (based on your saved details):</p>
          <ul className="mt-1 list-disc pl-5 text-muted-foreground">
            {missing.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {error ? <FormErrorBanner message={error} /> : null}

      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant={props.isPublished ? "outline" : "default"}
          onClick={toggle}
          disabled={pending || blocked}
        >
          {pending ? "Working..." : props.isPublished ? "Unpublish" : "Publish listing"}
        </Button>
        {props.isPublished ? (
          <Link href={`/stays/${props.slug}`} className={buttonVariants({ variant: "link" })}>
            View public page
          </Link>
        ) : null}
      </div>
    </section>
  );
}
