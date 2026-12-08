import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { formatUSD } from "@/lib/format";
import { PROPERTY_STATUS_LABELS, PROPERTY_TYPE_LABELS } from "@/lib/validations/property";
import type { Tables } from "@/src/types/supabase";

export function PropertyCard({ property }: { property: Tables<"properties"> }) {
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
        <Link
          href={`/properties/${property.id}/edit`}
          className={buttonVariants({ variant: "outline", size: "sm", className: "w-fit" })}
          aria-label={`Edit ${property.name}`}
        >
          Edit
        </Link>
      </CardContent>
    </Card>
  );
}
