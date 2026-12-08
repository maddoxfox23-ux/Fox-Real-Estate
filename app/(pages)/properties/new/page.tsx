import { createProperty } from "@/actions/properties";
import { PageHeader } from "@/components/layout/page-header";
import { PropertyForm } from "@/components/properties/property-form";

export default function NewPropertyPage() {
  return (
    <div className="grid gap-6">
      <PageHeader title="Add property" description="Tell us about the property and what it is used for." />
      <PropertyForm action={createProperty} />
    </div>
  );
}
