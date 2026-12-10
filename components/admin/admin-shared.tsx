import { Lock } from "lucide-react";
import type { RolePermission } from "@/lib/validations/admin-types";

/** The eight areas a role can grant access to, in the order they are shown. */
export const ENTITY_ORDER: RolePermission["entity"][] = [
  "properties",
  "tenants",
  "leases",
  "bookings",
  "expenses",
  "reports",
  "settings",
  "admin",
];

export const ENTITY_META: Record<string, { label: string; description: string }> = {
  properties: {
    label: "Properties",
    description: "Your buildings and units: addresses, values and status.",
  },
  tenants: {
    label: "Tenants",
    description: "People who rent from you: contact details and notes.",
  },
  leases: {
    label: "Leases",
    description: "Long-term rental agreements, rent schedules and payments.",
  },
  bookings: {
    label: "Bookings",
    description: "Short-term stays, guest details and booking payments.",
  },
  expenses: {
    label: "Expenses",
    description: "Repairs, utilities, taxes and their receipts.",
  },
  reports: {
    label: "Reports",
    description: "Income, expense and profit reports, and CSV downloads.",
  },
  settings: {
    label: "Settings",
    description: "Account settings such as booking rules and notifications.",
  },
  admin: {
    label: "Admin",
    description: "This admin area: roles, members and the audit log. Share with care.",
  },
};

export const PERMISSION_COLUMNS = [
  { key: "canCreate", label: "Create" },
  { key: "canRead", label: "Read" },
  { key: "canUpdate", label: "Update" },
  { key: "canDelete", label: "Delete" },
] as const;

export type PermissionKey = (typeof PERMISSION_COLUMNS)[number]["key"];

function humanize(value: string): string {
  const text = value.replace(/_/g, " ").trim();
  return text.length === 0 ? value : text.charAt(0).toUpperCase() + text.slice(1);
}

// Singular names for things that appear in the audit log (table or area names).
const AUDIT_ENTITY_LABELS: Record<string, string> = {
  properties: "Property",
  tenants: "Tenant",
  leases: "Lease",
  bookings: "Booking",
  expenses: "Expense",
  reports: "Report",
  settings: "Settings",
  admin: "Admin",
  account_roles: "Role",
  role_permissions: "Role permissions",
  accounts_memberships: "Team member",
  booking_settings: "Booking settings",
  property_booking_settings: "Property booking settings",
  rent_payments: "Rent payment",
  booking_payments: "Booking payment",
  feature_flags: "Feature switch",
  saved_views: "Saved view",
  form_layouts: "Form layout",
  nav_settings: "Menu settings",
  accounts: "Account",
};

/** The tables that are really audited, with plain labels for the audit "What" filter. */
export const AUDIT_ENTITY_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "properties", label: "Properties" },
  { value: "tenants", label: "Tenants" },
  { value: "leases", label: "Leases" },
  { value: "bookings", label: "Bookings" },
  { value: "expenses", label: "Expenses" },
  { value: "rent_payments", label: "Rent payments" },
  { value: "booking_payments", label: "Booking payments" },
  { value: "account_roles", label: "Roles" },
  { value: "role_permissions", label: "Role permissions" },
  { value: "accounts_memberships", label: "Team members" },
  { value: "booking_settings", label: "Booking settings" },
  { value: "property_booking_settings", label: "Property booking settings" },
  { value: "feature_flags", label: "Feature switches" },
  { value: "saved_views", label: "Saved views" },
  { value: "form_layouts", label: "Form layouts" },
  { value: "nav_settings", label: "Menu settings" },
];

export function entityLabel(entity: string): string {
  return AUDIT_ENTITY_LABELS[entity] ?? humanize(entity);
}

export function fieldLabel(key: string): string {
  return humanize(key);
}

/** Plain-language action name. Unknown values are shown capitalised rather than hidden. */
export function actionLabel(action: string): string {
  switch (action.toLowerCase()) {
    case "insert":
    case "create":
    case "created":
      return "Added";
    case "update":
    case "updated":
      return "Changed";
    case "delete":
    case "deleted":
      return "Removed";
    default:
      return humanize(action);
  }
}

export function actionBadgeVariant(action: string): "secondary" | "outline" | "destructive" {
  const label = actionLabel(action);
  if (label === "Added") return "secondary";
  if (label === "Removed") return "destructive";
  return "outline";
}

const WHEN = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  year: "numeric",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

/** Fixed to UTC so server and browser render the same text. */
export function formatWhen(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : `${WHEN.format(date)} UTC`;
}

export function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

/**
 * One place that turns a failed admin write into text for the screen.
 * Role and permission changes may ask the person to confirm their password again.
 */
export function adminErrorMessage(error: string): string {
  if (error.includes("reverification_required")) {
    return "Please confirm it's you: sign out and back in, then retry.";
  }
  return error;
}

export const READ_ONLY_REASON =
  "You can view this page but not change anything. Ask an account owner to give you edit access to Admin.";

/** Banner shown on every admin page when the viewer cannot make changes. */
export function ReadOnlyNotice() {
  return (
    <p
      role="note"
      className="flex items-start gap-2 rounded-lg border bg-muted/50 px-3 py-2 text-sm text-muted-foreground"
    >
      <Lock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span>
        <span className="font-medium text-foreground">View only.</span> {READ_ONLY_REASON}
      </span>
    </p>
  );
}
