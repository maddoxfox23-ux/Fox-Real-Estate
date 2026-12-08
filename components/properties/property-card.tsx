import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { formatUSD } from "@/lib/format";
import { PROPERTY_STATUS_LABELS, PROPERTY_TYPE_LABELS } from "@/lib/validations/property";
import type { Tables } from "@/src/types/supabase";

export type PropertyCardOccupancy = { tenantName: string; leaseId: string } | null;

export function PropertyCard({
  property,
  occupancy,
}: {
  property: Tables<"properties">;
  occupancy?: PropertyCardOccupancy;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{property.name}</CardTitle>
        <CardDescription>
          {property.city}, {property.state}
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3">
        <div className="flex flex-wrap gap-2">
          <Badge variant="secondary">{PROPERTY_TYPE_LABELS[property.property_type]}</Badge>
          <Badge variant="outline">{PROPERTY_STATUS_LABELS[property.status]}</Badge>
        </div>
        <div>
          <p className="text-xs text-muted-foreground">Current value</p>
          <p className="text-lg font-semibold">{formatUSD(property.current_value)}</p>
        </div>
        {property.property_type === "long_term_rental" ? (
          occupancy ? (
            <p className="text-sm">
              Tenant:{" "}
              <Link href={`/leases/${occupancy.leaseId}`} className="font-medium underline underline-offset-4">
                {occupancy.tenantName}
              </Link>
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">
              Vacant{" "}
              <Link
                href={`/leases/new?propertyId=${property.id}`}
                className="font-medium text-foreground underline underline-offset-4"
              >
                Add lease
              </Link>
            </p>
          )
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Link
            href={`/properties/${property.id}/edit`}
            className={buttonVariants({ variant: "outline", size: "sm", className: "w-fit" })}
            aria-label={`Edit ${property.name}`}
          >
            Edit
          </Link>
          {property.property_type === "short_term_rental" ? (
            <Link
              href={`/properties/${property.id}/calendar`}
              className={buttonVariants({ variant: "outline", size: "sm", className: "w-fit" })}
              aria-label={`View calendar for ${property.name}`}
            >
              View calendar
            </Link>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}
