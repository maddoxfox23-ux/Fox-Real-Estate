/**
 * Client-safe catalog of what saved views, form layouts and menu settings may refer to. No zod, no server imports.
 * Keep in step with the list pages, the record forms and components/nav/app-nav.tsx.
 */

import type { CustomEntity } from "@/lib/validations/custom-fields-types";
import type { ListEntity, NavItemKey } from "@/lib/validations/view-types";

export const LIST_ENTITIES = ["tenants", "leases", "bookings", "expenses"] as const;

export type ListColumn = {
  key: string;
  label: string;
  sortable: boolean;
  /** Must be part of every view. */
  alwaysVisible: boolean;
};

const column = (key: string, label: string, sortable = true, alwaysVisible = false): ListColumn => ({
  key,
  label,
  sortable,
  alwaysVisible,
});

/** In today's order, which is the built-in default. The Actions (Edit) column is not configurable. */
export const LIST_COLUMNS: Record<ListEntity, readonly ListColumn[]> = {
  tenants: [column("name", "Name", true, true), column("email", "Email"), column("phone", "Phone")],
  leases: [
    column("property", "Property", true, true),
    column("tenant", "Tenant"),
    column("rent", "Rent"),
    column("status", "Status"),
    column("paid_due", "Paid / due this month"),
    column("outstanding", "Outstanding"),
  ],
  bookings: [
    column("guest", "Guest", true, true),
    column("property", "Property"),
    column("check_in", "Check-in"),
    column("check_out", "Check-out"),
    column("nights", "Nights"),
    column("total", "Total"),
    column("paid", "Paid"),
    column("balance_due", "Balance due"),
    column("status", "Status"),
  ],
  expenses: [
    column("date", "Date", true, true),
    column("vendor", "Vendor"),
    column("category", "Category"),
    column("property", "Property"),
    column("amount", "Amount"),
    column("receipt", "Receipt", false),
  ],
};

export type FormFieldInfo = {
  /** The react-hook-form field name. */
  key: string;
  label: string;
  /** true = can never be hidden. */
  required: boolean;
};

const required = (key: string, label: string): FormFieldInfo => ({ key, label, required: true });
const optional = (key: string, label: string): FormFieldInfo => ({ key, label, required: false });

/**
 * `status` (it drives rent, occupancy and the calendar) and the booking `total` (a hidden stored total would not
 * follow date or rate changes) are locked like required fields.
 */
export const FORM_FIELDS: Record<CustomEntity, readonly FormFieldInfo[]> = {
  properties: [
    required("name", "Property name"),
    required("property_type", "Property type"),
    required("status", "Status"),
    required("address_line1", "Address"),
    optional("address_line2", "Address line 2"),
    required("city", "City"),
    required("state", "State"),
    required("postal_code", "Postal code"),
    optional("country", "Country"),
    optional("purchase_price", "Purchase price"),
    optional("current_value", "Current value"),
    optional("notes", "Notes"),
  ],
  tenants: [
    required("full_name", "Full name"),
    optional("email", "Email"),
    optional("phone", "Phone"),
    optional("notes", "Notes"),
  ],
  leases: [
    required("property_id", "Property"),
    required("primary_tenant_id", "Tenant"),
    required("start_date", "Start date"),
    optional("end_date", "End date"),
    required("status", "Status"),
    required("monthly_rent", "Monthly rent"),
    required("due_day", "Due day"),
    optional("security_deposit", "Security deposit"),
    optional("notes", "Notes"),
  ],
  bookings: [
    required("property_id", "Property"),
    required("guest_name", "Guest name"),
    optional("guest_email", "Guest email"),
    optional("guest_phone", "Guest phone"),
    required("check_in", "Check-in"),
    required("check_out", "Check-out"),
    optional("guest_count", "Guests"),
    required("nightly_rate", "Nightly rate"),
    required("total", "Total"),
    required("status", "Status"),
    optional("notes", "Notes"),
  ],
  expenses: [
    required("property_id", "Property"),
    required("category_id", "Category"),
    required("amount", "Amount"),
    required("expense_date", "Expense date"),
    optional("vendor", "Vendor"),
    optional("notes", "Notes"),
  ],
};

/** The sidebar in its standard order. The route is `/<key>`. The Admin link is not configurable. */
export const NAV_ITEMS: readonly { key: NavItemKey; label: string; canHide: boolean }[] = [
  { key: "dashboard", label: "Dashboard", canHide: false },
  { key: "tenants", label: "Tenants", canHide: true },
  { key: "leases", label: "Leases", canHide: true },
  { key: "bookings", label: "Bookings", canHide: true },
  { key: "expenses", label: "Expenses", canHide: true },
  { key: "reports", label: "Reports", canHide: true },
  { key: "account", label: "Account", canHide: false },
];
