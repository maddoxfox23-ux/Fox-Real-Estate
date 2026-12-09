import Link from "next/link";
import { notFound } from "next/navigation";
import { getPropertyBookingSettings, savePropertyBookingSettings } from "@/actions/booking-settings";
import { getListing } from "@/actions/listings";
import { GuestSettingsForm } from "@/components/booking-settings/guest-settings-form";
import { PageHeader } from "@/components/layout/page-header";
import { buttonVariants } from "@/components/ui/button";
import { ErrorCard } from "@/components/ui/error-card";

export default async function GuestSettingsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [listingResult, settingsResult] = await Promise.all([
    getListing(id),
    getPropertyBookingSettings(id),
  ]);
  if (!listingResult.ok) notFound();
  const listing = listingResult.data;

  if (listing.propertyType !== "short_term_rental") {
    return (
      <div className="grid gap-6">
        <PageHeader title="Guest emails & cancellation" description={listing.propertyName} />
        <p className="max-w-2xl rounded-xl border bg-card p-4 text-sm">
          Guest emails are only available for short-term rentals.
        </p>
      </div>
    );
  }

  return (
    <div className="grid gap-6">
      <PageHeader
        title="Guest emails & cancellation"
        description={listing.propertyName}
        actions={
          <Link href={`/properties/${id}/listing`} className={buttonVariants({ variant: "outline" })}>
            Listing
          </Link>
        }
      />
      {settingsResult.ok ? (
        <GuestSettingsForm settings={settingsResult.data} save={savePropertyBookingSettings.bind(null, id)} />
      ) : (
        <ErrorCard title="We couldn't load these settings" message={settingsResult.error} />
      )}
    </div>
  );
}
