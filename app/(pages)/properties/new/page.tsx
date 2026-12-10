import { createProperty } from "@/actions/properties";
import { loadCustomFields } from "@/components/custom-fields/load-custom-fields";
import { PageHeader } from "@/components/layout/page-header";
import { PropertyForm } from "@/components/properties/property-form";

export default async function NewPropertyPage() {
  const customFields = await loadCustomFields("properties");

  return (
    <div className="grid gap-6">
      <PageHeader title="Add property" description="Tell us about the property and what it is used for." />
      <PropertyForm action={createProperty} customFields={customFields} />
    </div>
  );
}
