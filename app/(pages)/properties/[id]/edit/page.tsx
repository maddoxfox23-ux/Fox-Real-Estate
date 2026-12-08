import { notFound } from "next/navigation";
import { deleteProperty, getProperty, updateProperty } from "@/actions/properties";
import { PageHeader } from "@/components/layout/page-header";
import { PropertyForm } from "@/components/properties/property-form";
import { DeletePropertyButton } from "@/components/properties/delete-property-button";

export default async function EditPropertyPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const result = await getProperty(id);
  if (!result.ok) notFound();
  const property = result.data;

  return (
    <div className="grid gap-6">
      <PageHeader
        title="Edit property"
        description={property.name}
        actions={<DeletePropertyButton id={property.id} name={property.name} action={deleteProperty} />}
      />
      <PropertyForm action={updateProperty.bind(null, property.id)} property={property} />
    </div>
  );
}
