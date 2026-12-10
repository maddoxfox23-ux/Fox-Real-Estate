import { createBooking } from "@/actions/bookings";
import { listProperties } from "@/actions/properties";
import { loadCustomFields } from "@/components/custom-fields/load-custom-fields";
import { PageHeader } from "@/components/layout/page-header";
import { BookingForm } from "@/components/bookings/booking-form";
import { ErrorCard } from "@/components/ui/error-card";

const UUID_SHAPE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
const DATE_SHAPE = /^\d{4}-\d{2}-\d{2}$/;

export default async function NewBookingPage({
  searchParams,
}: {
  searchParams: Promise<{ propertyId?: string | string[]; checkIn?: string | string[] }>;
}) {
  const { propertyId, checkIn } = await searchParams;
  const [properties, customFields] = await Promise.all([
    listProperties(),
    loadCustomFields("bookings"),
  ]);

  if (!properties.ok) {
    return <ErrorCard title="We couldn't load your properties" message={properties.error} />;
  }

  const eligible = properties.data
    .filter((p) => p.property_type === "short_term_rental" && p.status !== "sold")
    .map((p) => ({ id: p.id, name: p.name }));

  const safePropertyId =
    typeof propertyId === "string" && UUID_SHAPE.test(propertyId) ? propertyId : undefined;
  const safeCheckIn = typeof checkIn === "string" && DATE_SHAPE.test(checkIn) ? checkIn : undefined;

  return (
    <div className="grid gap-6">
      <PageHeader title="Add booking" description="Record a guest stay at a short-term rental." />
      <BookingForm
        action={createBooking}
        customFields={customFields}
        properties={eligible}
        defaultPropertyId={safePropertyId}
        defaultCheckIn={safeCheckIn}
      />
    </div>
  );
}
