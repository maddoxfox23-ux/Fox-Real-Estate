import Link from "next/link";
import { notFound } from "next/navigation";
import { buttonVariants } from "@/components/ui/button";
import { deleteProperty, getProperty, updateProperty } from "@/actions/properties";
import { loadCustomFields } from "@/components/custom-fields/load-custom-fields";
import { PageHeader } from "@/components/layout/page-header";
import { PropertyForm } from "@/components/properties/property-form";
import { DeletePropertyButton } from "@/components/properties/delete-property-button";

export default async function EditPropertyPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [result, customFields] = await Promise.all([getProperty(id), loadCustomFields("properties")]);
  if (!result.ok) notFound();
  const property = result.data;

  return (
    <div className="grid gap-6">
      <PageHeader
        title="Edit property"
        description={property.name}
        actions={
          <>
            {property.property_type === "short_term_rental" ? (
              <Link href={`/properties/${property.id}/listing`} className={buttonVariants({ variant: "outline" })}>
                Listing
              </Link>
            ) : null}
            <DeletePropertyButton id={property.id} name={property.name} action={deleteProperty} />
          </>
        }
      />
      <PropertyForm action={updateProperty.bind(null, property.id)} property={property} customFields={customFields} />
    </div>
  );
}
