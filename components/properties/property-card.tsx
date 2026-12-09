import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { TONE_BADGE } from "@/components/dashboard/stat-card";
import { formatUSD } from "@/lib/format";
import { cn } from "@/lib/utils";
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
  const isLongTerm = property.property_type === "long_term_rental";
  return (
    <Card className="h-full">
      <CardHeader>
        <CardTitle className="text-base font-semibold break-words">{property.name}</CardTitle>
        <CardDescription>
          {property.city}, {property.state}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-3">
        <div className="flex flex-wrap gap-1.5">
          <Badge variant="secondary">{PROPERTY_TYPE_LABELS[property.property_type]}</Badge>
          <Badge variant="outline">{PROPERTY_STATUS_LABELS[property.status]}</Badge>
          {isLongTerm ? (
            <Badge className={cn(occupancy ? TONE_BADGE.success : TONE_BADGE.warning)}>
              {occupancy ? "Occupied" : "Vacant"}
            </Badge>
          ) : null}
        </div>
        <div>
          <p className="text-xs text-muted-foreground">Current value</p>
          <p className="text-xl font-semibold tracking-tight tabular-nums">
            {formatUSD(property.current_value)}
          </p>
        </div>
        {isLongTerm ? (
          occupancy ? (
            <p className="text-sm">
              <span className="text-muted-foreground">Tenant:</span>{" "}
              <Link href={`/leases/${occupancy.leaseId}`} className="font-medium underline underline-offset-4">
                {occupancy.tenantName}
              </Link>
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">
              No active lease.{" "}
              <Link
                href={`/leases/new?propertyId=${property.id}`}
                className="font-medium text-foreground underline underline-offset-4"
              >
                Add lease
              </Link>
            </p>
          )
        ) : null}
        <div className="mt-auto flex flex-wrap gap-2 pt-1">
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
          {property.property_type === "short_term_rental" ? (
            <Link
              href={`/properties/${property.id}/listing`}
              className={buttonVariants({ variant: "outline", size: "sm", className: "w-fit" })}
              aria-label={`Manage public listing for ${property.name}`}
            >
              Listing
            </Link>
          ) : null}
          {property.property_type === "short_term_rental" ? (
            <Link
              href={`/properties/${property.id}/guest-settings`}
              className={buttonVariants({ variant: "outline", size: "sm", className: "w-fit" })}
              aria-label={`Guest emails and cancellation settings for ${property.name}`}
            >
              Guest emails
            </Link>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}
