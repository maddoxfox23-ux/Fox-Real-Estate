import { createProperty } from "@/actions/properties";
import { PropertyForm } from "@/components/properties/property-form";

export default function NewPropertyPage() {
  return (
    <div className="mx-auto grid max-w-2xl gap-6">
      <h1 className="text-2xl font-semibold tracking-tight">Add property</h1>
      <PropertyForm action={createProperty} />
    </div>
  );
}
