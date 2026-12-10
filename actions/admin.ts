"use server";

import { revalidatePath } from "next/cache";
import { assertAdmin } from "@/lib/auth/require-admin";
import { requireRecentAuth } from "@/lib/auth/reverification";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  auditFiltersSchema,
  createRoleSchema,
  memberUserIdSchema,
  roleIdSchema,
  setRolePermissionsSchema,
  updateRoleSchema,
} from "@/lib/validations/admin";
import {
  ADMIN_ENTITIES,
  type AdminMember,
  type AdminOverview,
  type AuditData,
  type AuditFilters,
  type AuditLogPage,
  type AuditRow,
  type CreateRoleInput,
  type RoleDetail,
  type RolePermission,
  type RoleSummary,
  type UpdateRoleInput,
} from "@/lib/validations/admin-types";
import { planGateError } from "@/lib/auth/plan";
import { planLimitMessage } from "@/lib/validations/billing";
import { fieldErrorsFromIssues } from "@/lib/validations/money";
import type { ActionResult } from "@/lib/validations/result";
import type { Json, Tables } from "@/src/types/supabase";

type SupabaseClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;
type DbError = { code?: string; message?: string };
type Failure = { ok: false; error: string; fieldErrors?: Record<string, string[]> };

const GENERIC_ERROR = "Something went wrong. Please try again.";
const ROLE_NOT_FOUND = "Role not found";
const SYSTEM_ROLE_ORDER = ["Owner", "Member", "Manager", "Bookkeeper", "Viewer"];

/** Maps database error codes to friendly text. Raw database messages are logged, never returned. */
function friendlyError(context: string, error: DbError): string {
  console.error(`[actions/admin:${context}]`, error);
  const limit = planLimitMessage(error);
  if (limit) return limit;
  const detail = error.message ?? "";
  switch (error.code) {
    case "42501":
      return "You don't have permission to do that";
    case "28000":
      return "Not signed in";
    case "AR001":
      return "An account must keep at least one Owner.";
    case "AR002":
      return "You can't change your own role or the permissions of your own role.";
    case "AR003":
      return "You can't give out a role or permission that is above your own access.";
    case "AR004":
      if (detail.includes("role_in_use")) {
        return "This role is still assigned to members. Move them to another role first.";
      }
      if (detail.includes("owner_role_fixed")) return "The Owner role is fixed and can't be changed.";
      if (detail.includes("system_role_fixed")) return "Built-in roles can't be renamed or deleted.";
      return "This role can't be changed.";
    case "AR005":
      return detail.includes("member_not_found") ? "Member not found" : ROLE_NOT_FOUND;
    case "23505":
      return "A role with this name already exists.";
    default:
      return GENERIC_ERROR;
  }
}

function dbFailure(context: string, error: DbError): Failure {
  const message = friendlyError(context, error);
  if (error.code === "23505") return { ok: false, error: message, fieldErrors: { name: [message] } };
  return { ok: false, error: message };
}

function validationFailure(issues: ReadonlyArray<{ path: PropertyKey[]; message: string }>): Failure {
  return {
    ok: false,
    error: "Please fix the highlighted fields",
    fieldErrors: fieldErrorsFromIssues(issues),
  };
}

function revalidateRoles(roleId?: string): void {
  revalidatePath("/admin");
  revalidatePath("/admin/roles");
  if (roleId) revalidatePath(`/admin/roles/${roleId}`);
  revalidatePath("/admin/audit");
}

function revalidateMembers(): void {
  revalidatePath("/admin");
  revalidatePath("/admin/members");
  revalidatePath("/admin/roles");
  revalidatePath("/admin/audit");
  revalidatePath("/account");
}

function sortRoles(roles: RoleSummary[]): RoleSummary[] {
  const rank = (role: RoleSummary): number => {
    if (!role.isSystem) return SYSTEM_ROLE_ORDER.length;
    const index = SYSTEM_ROLE_ORDER.indexOf(role.name);
    return index === -1 ? SYSTEM_ROLE_ORDER.length : index;
  };
  return [...roles].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
}

async function loadRoleSummaries(
  supabase: SupabaseClient,
  accountId: string,
): Promise<{ ok: true; data: RoleSummary[] } | Failure> {
  const [rolesResult, membersResult] = await Promise.all([
    supabase.from("account_roles").select("*").eq("account_id", accountId),
    supabase.from("accounts_memberships").select("role_id").eq("account_id", accountId),
  ]);
  if (rolesResult.error) return dbFailure("loadRoleSummaries", rolesResult.error);
  if (membersResult.error) return dbFailure("loadRoleSummaries", membersResult.error);

  // A member with no role_id yet counts as the system Member role (same fallback the database uses).
  const memberRoleId = rolesResult.data.find((r) => r.is_system && r.name === "Member")?.id;
  const counts = new Map<string, number>();
  for (const member of membersResult.data) {
    const key = member.role_id ?? memberRoleId;
    if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  return {
    ok: true,
    data: sortRoles(
      rolesResult.data.map((role) => ({
        id: role.id,
        name: role.name,
        description: role.description,
        isSystem: role.is_system,
        memberCount: counts.get(role.id) ?? 0,
      })),
    ),
  };
}

type PermissionRow = Pick<
  Tables<"role_permissions">,
  "entity" | "can_create" | "can_read" | "can_update" | "can_delete"
>;

/** Always returns all 8 entities in ADMIN_ENTITIES order; missing rows mean no access. */
function fullMatrix(rows: PermissionRow[]): RolePermission[] {
  const byEntity = new Map(rows.map((row) => [row.entity, row]));
  return ADMIN_ENTITIES.map((entity) => {
    const row = byEntity.get(entity);
    return {
      entity,
      canCreate: row?.can_create ?? false,
      canRead: row?.can_read ?? false,
      canUpdate: row?.can_update ?? false,
      canDelete: row?.can_delete ?? false,
    };
  });
}

async function loadMembers(
  supabase: SupabaseClient,
  accountId: string,
): Promise<{ ok: true; data: AdminMember[] } | Failure> {
  const { data, error } = await supabase.rpc("admin_list_members", { p_account_id: accountId });
  if (error) return dbFailure("loadMembers", error);
  return {
    ok: true,
    data: data.map((row) => ({
      userId: row.user_id,
      email: row.email,
      fullName: row.full_name,
      legacyRole: row.role === "owner" ? "owner" : "member",
      roleId: row.role_id,
      roleName: row.role_name,
      joinedAt: row.joined_at,
      isSelf: row.is_self,
    })),
  };
}

function toAuditData(value: Json | null): AuditData | null {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return null;
  return value;
}

function changedKeysOf(oldData: AuditData | null, newData: AuditData | null): string[] {
  const keys = new Set([...Object.keys(oldData ?? {}), ...Object.keys(newData ?? {})]);
  return [...keys]
    .filter((key) => JSON.stringify(oldData?.[key]) !== JSON.stringify(newData?.[key]))
    .sort();
}

function toAuditRows(rows: Tables<"audit_log">[], members: AdminMember[]): AuditRow[] {
  const byUser = new Map(members.map((m) => [m.userId, m]));
  return rows.map((row) => {
    const oldData = toAuditData(row.old_data);
    const newData = toAuditData(row.new_data);
    const member = row.actor_user_id ? byUser.get(row.actor_user_id) : undefined;
    const actorLabel = row.actor_user_id
      ? (member?.email ?? member?.fullName ?? row.actor_user_id)
      : "System";
    return {
      id: row.id,
      changedAt: row.changed_at,
      actorUserId: row.actor_user_id,
      actorLabel,
      entity: row.entity,
      recordId: row.record_id,
      action: row.action,
      oldData,
      newData,
      changedKeys: changedKeysOf(oldData, newData),
    };
  });
}

/** Member names for labels; failures only cost the nicer label, so they are logged and ignored. */
async function loadMembersForLabels(supabase: SupabaseClient, accountId: string): Promise<AdminMember[]> {
  const result = await loadMembers(supabase, accountId);
  return result.ok ? result.data : [];
}

function nextDayIso(date: string): string {
  const day = new Date(`${date}T00:00:00.000Z`);
  day.setUTCDate(day.getUTCDate() + 1);
  return day.toISOString();
}

// ---------------------------------------------------------------------------------------------
// Roles
// ---------------------------------------------------------------------------------------------

export async function listRoles(): Promise<ActionResult<RoleSummary[]>> {
  const access = await assertAdmin("read");
  if (!access.ok) return access;

  try {
    const supabase = await createSupabaseServerClient();
    return await loadRoleSummaries(supabase, access.data.accountId);
  } catch (error) {
    console.error("[actions/admin:listRoles]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

export async function getRole(id: string): Promise<ActionResult<RoleDetail>> {
  const access = await assertAdmin("read");
  if (!access.ok) return access;
  if (!roleIdSchema.safeParse(id).success) return { ok: false, error: ROLE_NOT_FOUND };

  try {
    const supabase = await createSupabaseServerClient();
    const [summaries, permissions] = await Promise.all([
      loadRoleSummaries(supabase, access.data.accountId),
      supabase
        .from("role_permissions")
        .select("entity, can_create, can_read, can_update, can_delete")
        .eq("role_id", id)
        .eq("account_id", access.data.accountId),
    ]);
    if (!summaries.ok) return summaries;
    if (permissions.error) return dbFailure("getRole", permissions.error);

    const summary = summaries.data.find((role) => role.id === id);
    if (!summary) return { ok: false, error: ROLE_NOT_FOUND };
    return { ok: true, data: { ...summary, permissions: fullMatrix(permissions.data) } };
  } catch (error) {
    console.error("[actions/admin:getRole]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

export async function createRole(input: CreateRoleInput): Promise<ActionResult<{ id: string }>> {
  const access = await assertAdmin("update");
  if (!access.ok) return access;

  const parsed = createRoleSchema.safeParse(input);
  if (!parsed.success) return validationFailure(parsed.error.issues);

  const recent = await requireRecentAuth();
  if (!recent.ok) return recent;

  const accountId = access.data.accountId;
  const { name, description, copyFromRoleId } = parsed.data;

  try {
    const supabase = await createSupabaseServerClient();

    let sourcePermissions: PermissionRow[] = [];
    if (copyFromRoleId) {
      const [source, permissions] = await Promise.all([
        supabase
          .from("account_roles")
          .select("id")
          .eq("id", copyFromRoleId)
          .eq("account_id", accountId)
          .maybeSingle(),
        supabase
          .from("role_permissions")
          .select("entity, can_create, can_read, can_update, can_delete")
          .eq("role_id", copyFromRoleId)
          .eq("account_id", accountId),
      ]);
      if (source.error) return dbFailure("createRole", source.error);
      if (!source.data) {
        return {
          ok: false,
          error: ROLE_NOT_FOUND,
          fieldErrors: { copyFromRoleId: [ROLE_NOT_FOUND] },
        };
      }
      if (permissions.error) return dbFailure("createRole", permissions.error);
      sourcePermissions = permissions.data;
    }

    const { data: created, error } = await supabase
      .from("account_roles")
      .insert({ account_id: accountId, name, description, is_system: false })
      .select("id")
      .single();
    if (error) return dbFailure("createRole", error);

    if (sourcePermissions.length > 0) {
      const { error: copyError } = await supabase.from("role_permissions").insert(
        sourcePermissions.map((row) => ({
          role_id: created.id,
          account_id: accountId,
          entity: row.entity,
          can_create: row.can_create,
          can_read: row.can_read,
          can_update: row.can_update,
          can_delete: row.can_delete,
        })),
      );
      if (copyError) {
        // e.g. AR003: copying a role with more access than the editor holds. Do not leave a half-made role behind.
        const failure = dbFailure("createRole:copyPermissions", copyError);
        const { error: cleanupError } = await supabase
          .from("account_roles")
          .delete()
          .eq("id", created.id)
          .eq("account_id", accountId);
        if (cleanupError) console.error("[actions/admin:createRole:cleanup]", cleanupError);
        return failure;
      }
    }

    revalidateRoles(created.id);
    return { ok: true, data: { id: created.id } };
  } catch (error) {
    console.error("[actions/admin:createRole]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

export async function updateRole(
  id: string,
  input: UpdateRoleInput,
): Promise<ActionResult<{ id: string }>> {
  const access = await assertAdmin("update");
  if (!access.ok) return access;
  if (!roleIdSchema.safeParse(id).success) return { ok: false, error: ROLE_NOT_FOUND };

  const parsed = updateRoleSchema.safeParse(input);
  if (!parsed.success) return validationFailure(parsed.error.issues);

  const recent = await requireRecentAuth();
  if (!recent.ok) return recent;

  const accountId = access.data.accountId;

  try {
    const supabase = await createSupabaseServerClient();
    const { data: existing, error: existingError } = await supabase
      .from("account_roles")
      .select("id, name, is_system")
      .eq("id", id)
      .eq("account_id", accountId)
      .maybeSingle();
    if (existingError) return dbFailure("updateRole", existingError);
    if (!existing) return { ok: false, error: ROLE_NOT_FOUND };

    if (existing.is_system && parsed.data.name !== existing.name) {
      const message = "Built-in roles can't be renamed.";
      return { ok: false, error: message, fieldErrors: { name: [message] } };
    }

    const { data, error } = await supabase
      .from("account_roles")
      .update({ name: parsed.data.name, description: parsed.data.description })
      .eq("id", id)
      .eq("account_id", accountId)
      .select("id")
      .maybeSingle();
    if (error) return dbFailure("updateRole", error);
    if (!data) return { ok: false, error: ROLE_NOT_FOUND };

    revalidateRoles(id);
    return { ok: true, data: { id: data.id } };
  } catch (error) {
    console.error("[actions/admin:updateRole]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

export async function deleteRole(id: string): Promise<ActionResult<{ id: string }>> {
  const access = await assertAdmin("update");
  if (!access.ok) return access;
  if (!roleIdSchema.safeParse(id).success) return { ok: false, error: ROLE_NOT_FOUND };

  const recent = await requireRecentAuth();
  if (!recent.ok) return recent;

  const accountId = access.data.accountId;

  try {
    const supabase = await createSupabaseServerClient();
    const summaries = await loadRoleSummaries(supabase, accountId);
    if (!summaries.ok) return summaries;
    const role = summaries.data.find((candidate) => candidate.id === id);
    if (!role) return { ok: false, error: ROLE_NOT_FOUND };
    if (role.isSystem) return { ok: false, error: "Built-in roles can't be renamed or deleted." };
    if (role.memberCount > 0) {
      return {
        ok: false,
        error: "This role is still assigned to members. Move them to another role first.",
      };
    }

    const { data, error } = await supabase
      .from("account_roles")
      .delete()
      .eq("id", id)
      .eq("account_id", accountId)
      .select("id")
      .maybeSingle();
    if (error) return dbFailure("deleteRole", error);
    if (!data) return { ok: false, error: ROLE_NOT_FOUND };

    revalidateRoles(id);
    return { ok: true, data: { id: data.id } };
  } catch (error) {
    console.error("[actions/admin:deleteRole]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

/**
 * Saves the entities given (others are untouched). Only changed or missing rows are written, so a flag the editor
 * does not hold is never re-asserted. The writes are separate statements: if one fails, earlier ones stay applied
 * (the error says so and the UI should reload the role).
 */
export async function setRolePermissions(
  roleId: string,
  permissions: RolePermission[],
): Promise<ActionResult<{ id: string }>> {
  const access = await assertAdmin("update");
  if (!access.ok) return access;
  if (!roleIdSchema.safeParse(roleId).success) return { ok: false, error: ROLE_NOT_FOUND };

  const parsed = setRolePermissionsSchema.safeParse(permissions);
  if (!parsed.success) return validationFailure(parsed.error.issues);

  const recent = await requireRecentAuth();
  if (!recent.ok) return recent;

  const accountId = access.data.accountId;

  try {
    const supabase = await createSupabaseServerClient();
    const { data: role, error: roleError } = await supabase
      .from("account_roles")
      .select("id, name, is_system")
      .eq("id", roleId)
      .eq("account_id", accountId)
      .maybeSingle();
    if (roleError) return dbFailure("setRolePermissions", roleError);
    if (!role) return { ok: false, error: ROLE_NOT_FOUND };
    if (role.is_system && role.name === "Owner") {
      return { ok: false, error: "The Owner role is fixed and can't be changed." };
    }

    const { data: current, error: currentError } = await supabase
      .from("role_permissions")
      .select("entity, can_create, can_read, can_update, can_delete")
      .eq("role_id", roleId)
      .eq("account_id", accountId);
    if (currentError) return dbFailure("setRolePermissions", currentError);
    const existing = new Map(current.map((row) => [row.entity, row]));

    const inserts: Array<{
      role_id: string;
      account_id: string;
      entity: RolePermission["entity"];
      can_create: boolean;
      can_read: boolean;
      can_update: boolean;
      can_delete: boolean;
    }> = [];
    const updates: RolePermission[] = [];
    for (const wanted of parsed.data) {
      const row = existing.get(wanted.entity);
      if (!row) {
        inserts.push({
          role_id: roleId,
          account_id: accountId,
          entity: wanted.entity,
          can_create: wanted.canCreate,
          can_read: wanted.canRead,
          can_update: wanted.canUpdate,
          can_delete: wanted.canDelete,
        });
      } else if (
        row.can_create !== wanted.canCreate ||
        row.can_read !== wanted.canRead ||
        row.can_update !== wanted.canUpdate ||
        row.can_delete !== wanted.canDelete
      ) {
        updates.push(wanted);
      }
    }

    const partial = " Some changes may have been saved. Reload to see the current permissions.";
    if (inserts.length > 0) {
      const { error } = await supabase.from("role_permissions").insert(inserts);
      if (error) {
        const failure = dbFailure("setRolePermissions:insert", error);
        return { ...failure, error: failure.error + partial };
      }
    }
    for (const wanted of updates) {
      const { error } = await supabase
        .from("role_permissions")
        .update({
          can_create: wanted.canCreate,
          can_read: wanted.canRead,
          can_update: wanted.canUpdate,
          can_delete: wanted.canDelete,
        })
        .eq("role_id", roleId)
        .eq("account_id", accountId)
        .eq("entity", wanted.entity);
      if (error) {
        const failure = dbFailure("setRolePermissions:update", error);
        return { ...failure, error: failure.error + partial };
      }
    }

    revalidateRoles(roleId);
    return { ok: true, data: { id: roleId } };
  } catch (error) {
    console.error("[actions/admin:setRolePermissions]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

// ---------------------------------------------------------------------------------------------
// Members
// ---------------------------------------------------------------------------------------------

export async function listMembers(): Promise<ActionResult<AdminMember[]>> {
  const access = await assertAdmin("read");
  if (!access.ok) return access;

  try {
    const supabase = await createSupabaseServerClient();
    return await loadMembers(supabase, access.data.accountId);
  } catch (error) {
    console.error("[actions/admin:listMembers]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

export async function setMemberRole(
  userId: string,
  roleId: string,
): Promise<ActionResult<{ userId: string; roleId: string }>> {
  const access = await assertAdmin("update");
  if (!access.ok) return access;

  const parsedUser = memberUserIdSchema.safeParse(userId);
  if (!parsedUser.success) return { ok: false, error: "Member not found" };
  const parsedRole = roleIdSchema.safeParse(roleId);
  if (!parsedRole.success) return { ok: false, error: ROLE_NOT_FOUND };

  const recent = await requireRecentAuth();
  if (!recent.ok) return recent;

  try {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.rpc("admin_set_member_role", {
      p_account_id: access.data.accountId,
      p_user_id: parsedUser.data,
      p_role_id: parsedRole.data,
    });
    if (error) return dbFailure("setMemberRole", error);

    revalidateMembers();
    return { ok: true, data: { userId: parsedUser.data, roleId: parsedRole.data } };
  } catch (error) {
    console.error("[actions/admin:setMemberRole]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

// ---------------------------------------------------------------------------------------------
// Audit log + overview
// ---------------------------------------------------------------------------------------------

export async function listAuditLog(filters: AuditFilters = {}): Promise<ActionResult<AuditLogPage>> {
  const access = await assertAdmin("read");
  if (!access.ok) return access;

  const parsed = auditFiltersSchema.safeParse(filters ?? {});
  if (!parsed.success) return validationFailure(parsed.error.issues);
  const f = parsed.data;
  const accountId = access.data.accountId;

  try {
    const gate = await planGateError(accountId, "auditLog");
    if (gate) return { ok: false, error: gate };
    const supabase = await createSupabaseServerClient();

    // Always scoped to the active account (a platform admin could otherwise read every account through RLS).
    const fetchPage = (page: number) => {
      let query = supabase
        .from("audit_log")
        .select("*", { count: "exact" })
        .eq("account_id", accountId);
      if (f.entity) query = query.eq("entity", f.entity);
      if (f.action) query = query.eq("action", f.action);
      if (f.actorUserId) query = query.eq("actor_user_id", f.actorUserId);
      if (f.dateFrom) query = query.gte("changed_at", `${f.dateFrom}T00:00:00.000Z`);
      if (f.dateTo) query = query.lt("changed_at", nextDayIso(f.dateTo));
      const from = (page - 1) * f.pageSize;
      return query
        .order("changed_at", { ascending: false })
        .order("id", { ascending: false })
        .range(from, from + f.pageSize - 1);
    };

    let page = f.page;
    let result = await fetchPage(page);
    if (result.error?.code === "PGRST103" && page !== 1) {
      // Requested page is past the end: fall back to the first page and report that page.
      page = 1;
      result = await fetchPage(page);
    }
    if (result.error) return dbFailure("listAuditLog", result.error);

    const members = await loadMembersForLabels(supabase, accountId);
    return {
      ok: true,
      data: {
        rows: toAuditRows(result.data, members),
        total: result.count ?? 0,
        page,
        pageSize: f.pageSize,
      },
    };
  } catch (error) {
    console.error("[actions/admin:listAuditLog]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

export async function getAdminOverview(): Promise<ActionResult<AdminOverview>> {
  const access = await assertAdmin("read");
  if (!access.ok) return access;
  const accountId = access.data.accountId;

  try {
    const supabase = await createSupabaseServerClient();
    const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

    const [members, roles, recentCount, recent] = await Promise.all([
      loadMembers(supabase, accountId),
      supabase
        .from("account_roles")
        .select("id", { count: "exact", head: true })
        .eq("account_id", accountId),
      supabase
        .from("audit_log")
        .select("id", { count: "exact", head: true })
        .eq("account_id", accountId)
        .gte("changed_at", weekAgo),
      supabase
        .from("audit_log")
        .select("*")
        .eq("account_id", accountId)
        .order("changed_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(5),
    ]);
    if (!members.ok) return members;
    if (roles.error) return dbFailure("getAdminOverview", roles.error);
    if (recentCount.error) return dbFailure("getAdminOverview", recentCount.error);
    if (recent.error) return dbFailure("getAdminOverview", recent.error);
    const auditLocked = (await planGateError(accountId, "auditLog")) !== null;

    return {
      ok: true,
      data: {
        memberCount: members.data.length,
        roleCount: roles.count ?? 0,
        auditEventsLast7Days: auditLocked ? 0 : (recentCount.count ?? 0),
        isPlatformAdmin: access.data.isPlatformAdmin,
        recentAudit: auditLocked ? [] : toAuditRows(recent.data, members.data),
        auditLocked,
      },
    };
  } catch (error) {
    console.error("[actions/admin:getAdminOverview]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}
