import type { Json } from "@/src/types/supabase";

/**
 * Client-safe types and constants for the admin console (Phase 6B-1). No zod, no server imports,
 * so "use client" components can import from here (or from lib/validations/admin, which re-exports it).
 */

export const ADMIN_ENTITIES = [
  "properties",
  "tenants",
  "leases",
  "bookings",
  "expenses",
  "reports",
  "settings",
  "admin",
] as const;
export type AdminEntity = (typeof ADMIN_ENTITIES)[number];

export const PERMISSION_ACTIONS = ["create", "read", "update", "delete"] as const;
export type PermissionAction = (typeof PERMISSION_ACTIONS)[number];

export const AUDIT_ACTIONS = ["insert", "update", "delete"] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];

/** Returned as `error` by role/permission writes when the user must re-enter their password (Clerk reverification). */
export const REVERIFICATION_REQUIRED = "reverification_required";

/** Returned as `error` by report actions (and mapped to HTTP 403 by report routes) when reports.read is missing. */
export const REPORTS_FORBIDDEN = "You don't have permission to view reports";

export type RolePermission = {
  entity: AdminEntity;
  canCreate: boolean;
  canRead: boolean;
  canUpdate: boolean;
  canDelete: boolean;
};

export type RoleSummary = {
  id: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  memberCount: number;
};

/** `permissions` always has all 8 entities, in ADMIN_ENTITIES order. */
export type RoleDetail = RoleSummary & { permissions: RolePermission[] };

export type CreateRoleInput = {
  name: string;
  description?: string | null;
  copyFromRoleId?: string | null;
};

export type UpdateRoleInput = {
  name: string;
  description?: string | null;
};

export type AdminMember = {
  userId: string;
  email: string | null;
  fullName: string | null;
  legacyRole: "owner" | "member";
  roleId: string | null;
  roleName: string | null;
  joinedAt: string;
  isSelf: boolean;
};

export type AuditFilters = {
  /** Table name of the audited record, e.g. "properties", "account_roles", "accounts_memberships". */
  entity?: string | null;
  action?: AuditAction | "" | null;
  actorUserId?: string | null;
  /** "YYYY-MM-DD", inclusive (UTC). */
  dateFrom?: string | null;
  /** "YYYY-MM-DD", inclusive (UTC). */
  dateTo?: string | null;
  /** 1-based. Default 1. */
  page?: number;
  /** 1-100. Default 25. */
  pageSize?: number;
};

export type AuditData = { [key: string]: Json | undefined };

export type AuditRow = {
  id: string;
  changedAt: string;
  /** null for system work (public checkout, cron, SQL Editor). */
  actorUserId: string | null;
  /** Email or full name when the actor is a known member, "System" when there is no actor, else the user id. */
  actorLabel: string;
  entity: string;
  recordId: string | null;
  action: AuditAction;
  oldData: AuditData | null;
  newData: AuditData | null;
  /** Keys whose values differ between oldData and newData (all keys for inserts and deletes). Sorted. */
  changedKeys: string[];
};

export type AuditLogPage = {
  rows: AuditRow[];
  total: number;
  /** The page actually returned (may differ from the request if it was out of range). */
  page: number;
  pageSize: number;
};

export type AdminOverview = {
  memberCount: number;
  roleCount: number;
  auditEventsLast7Days: number;
  isPlatformAdmin: boolean;
  recentAudit: AuditRow[];
  /** Below the Portfolio plan: recentAudit is empty and the count is 0. */
  auditLocked: boolean;
};
