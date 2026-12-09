import Link from "next/link";
import { notFound } from "next/navigation";
import {
  deleteListingPhoto,
  getListing,
  reorderListingPhotos,
  saveListing,
  setPublished,
  updateListingPhoto,
  uploadListingPhoto,
} from "@/actions/listings";
import { PageHeader } from "@/components/layout/page-header";
import { ListingForm } from "@/components/listing/listing-form";
import { PhotoManager } from "@/components/listing/photo-manager";
import { PublishPanel } from "@/components/listing/publish-panel";
import { buttonVariants } from "@/components/ui/button";

export default async function ListingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const result = await getListing(id);
  if (!result.ok) notFound();
  const listing = result.data;

  if (listing.propertyType !== "short_term_rental") {
    return (
      <div className="grid gap-6">
        <PageHeader title="Listing" description={listing.propertyName} />
        <p className="max-w-2xl rounded-xl border bg-card p-4 text-sm">
          Public listings are only available for short-term rentals. Change the property type on the{" "}
          <Link href={`/properties/${id}/edit`} className="font-medium underline underline-offset-4">
            edit page
          </Link>{" "}
          if this is a vacation rental.
        </p>
      </div>
    );
  }

  return (
    <div className="grid gap-6">
      <PageHeader
        title="Listing"
        description={listing.propertyName}
        actions={
          <div className="flex flex-wrap gap-2">
            <Link href={`/properties/${id}/guest-settings`} className={buttonVariants({ variant: "outline" })}>
              Guest emails
            </Link>
            <Link href={`/properties/${id}/edit`} className={buttonVariants({ variant: "outline" })}>
              Edit property
            </Link>
          </div>
        }
      />
      <p className="max-w-2xl rounded-lg bg-muted/50 px-3 py-2 text-sm text-muted-foreground">
        Looking for the cancellation policy or the emails guests receive? They are on the{" "}
        <Link
          href={`/properties/${id}/guest-settings`}
          className="font-medium text-foreground underline underline-offset-4"
        >
          Guest emails &amp; cancellation
        </Link>{" "}
        page.
      </p>
      <PublishPanel
        propertyId={id}
        isPublished={listing.isPublished}
        slug={listing.slug ?? ""}
        title={listing.title ?? ""}
        description={listing.description ?? ""}
        nightlyRate={listing.nightlyRate}
        maxGuests={listing.maxGuests ?? 0}
        checkInTime={listing.checkInTime}
        checkOutTime={listing.checkOutTime}
        photoCount={listing.photos.length}
        setPublished={setPublished}
      />
      <ListingForm
        propertyName={listing.propertyName}
        details={{
          slug: listing.slug ?? "",
          title: listing.title ?? "",
          description: listing.description ?? "",
          nightlyRate: listing.nightlyRate,
          cleaningFee: listing.cleaningFee,
          maxGuests: listing.maxGuests ?? 2,
          checkInTime: listing.checkInTime,
          checkOutTime: listing.checkOutTime,
          taxPercent: listing.taxPercent,
        }}
        save={saveListing.bind(null, id)}
      />
      <PhotoManager
        propertyId={id}
        photos={listing.photos}
        upload={uploadListingPhoto}
        remove={deleteListingPhoto}
        update={updateListingPhoto}
        reorder={reorderListingPhotos}
      />
    </div>
  );
}
