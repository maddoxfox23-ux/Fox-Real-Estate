import { createBooking } from "@/actions/bookings";
import { listProperties } from "@/actions/properties";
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
  const properties = await listProperties();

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
    <div className="mx-auto grid max-w-2xl gap-6">
      <h1 className="text-2xl font-semibold tracking-tight">Add booking</h1>
      <BookingForm
        action={createBooking}
        properties={eligible}
        defaultPropertyId={safePropertyId}
        defaultCheckIn={safeCheckIn}
      />
    </div>
  );
}
