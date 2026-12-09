import { cache } from "react";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  ADMIN_ENTITIES,
  type AdminEntity,
  type PermissionAction,
  type RolePermission,
} from "@/lib/validations/admin-types";

/**
 * Server-only (never import from "use client" files). NOT a "use server" file.
 * Reads the CALLER's permissions through RPC my_permissions with the user-JWT client (never the service role).
 */

function isAdminEntity(value: string): value is AdminEntity {
  return ADMIN_ENTITIES.some((entity) => entity === value);
}

async function fetchMyPermissionsUncached(accountId: string): Promise<RolePermission[] | null> {
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.rpc("my_permissions", { p_account_id: accountId });
    if (error) {
      console.error("[lib/auth/permissions:my_permissions]", error);
      return null;
    }
    const rows: RolePermission[] = [];
    for (const row of data) {
      if (!isAdminEntity(row.entity)) continue;
      rows.push({
        entity: row.entity,
        canCreate: row.can_create,
        canRead: row.can_read,
        canUpdate: row.can_update,
        canDelete: row.can_delete,
      });
    }
    return rows;
  } catch (error) {
    console.error("[lib/auth/permissions:my_permissions]", error);
    return null;
  }
}

/** Per-request memoized. null means the lookup failed (callers must fail closed). Empty array = not a member. */
export const fetchMyPermissions = cache(fetchMyPermissionsUncached);

/** Fails closed: any error, a missing row or a non-member returns false. */
export async function hasPermission(
  accountId: string,
  entity: AdminEntity,
  action: PermissionAction,
): Promise<boolean> {
  const rows = await fetchMyPermissions(accountId);
  const row = rows?.find((candidate) => candidate.entity === entity);
  if (!row) return false;
  switch (action) {
    case "create":
      return row.canCreate;
    case "read":
      return row.canRead;
    case "update":
      return row.canUpdate;
    case "delete":
      return row.canDelete;
  }
}
