import { notFound } from "next/navigation";
import { getCurrentAccount } from "@/actions/accounts";
import { deleteBooking, getBooking, updateBooking } from "@/actions/bookings";
import { listProperties } from "@/actions/properties";
import { BookingForm } from "@/components/bookings/booking-form";
import { loadCustomFields } from "@/components/custom-fields/load-custom-fields";
import { PageHeader } from "@/components/layout/page-header";
import { DeleteBookingButton } from "@/components/bookings/delete-booking-button";
import { ErrorCard } from "@/components/ui/error-card";

export default async function EditBookingPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [bookingResult, properties, account, customFields] = await Promise.all([
    getBooking(id),
    listProperties(),
    getCurrentAccount(),
    loadCustomFields("bookings"),
  ]);
  if (!bookingResult.ok) notFound();
  if (!properties.ok) {
    return <ErrorCard title="We couldn't load your properties" message={properties.error} />;
  }
  const booking = bookingResult.data;

  // Keep the booking's current property selectable even if it no longer qualifies.
  const eligible = properties.data
    .filter(
      (p) =>
        p.id === booking.property_id ||
        (p.property_type === "short_term_rental" && p.status !== "sold"),
    )
    .map((p) => ({ id: p.id, name: p.name }));

  const isOwner = account.ok && account.data.role === "owner";

  return (
    <div className="grid gap-6">
      <PageHeader
        title="Edit booking"
        description={booking.guest_name}
        actions={
          isOwner ? (
            <DeleteBookingButton
              id={booking.id}
              label={`The booking for ${booking.guest_name}`}
              action={deleteBooking}
            />
          ) : null
        }
      />
      <BookingForm
        action={updateBooking.bind(null, booking.id)}
        properties={eligible}
        booking={booking}
        customFields={customFields}
      />
    </div>
  );
}
