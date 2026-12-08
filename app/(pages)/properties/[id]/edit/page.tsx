import { notFound } from "next/navigation";
import { deleteProperty, getProperty, updateProperty } from "@/actions/properties";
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
    <div className="mx-auto grid max-w-2xl gap-6">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold tracking-tight">Edit property</h1>
        <DeletePropertyButton id={property.id} name={property.name} action={deleteProperty} />
      </div>
      <PropertyForm action={updateProperty.bind(null, property.id)} property={property} />
    </div>
  );
}
