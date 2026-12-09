import "server-only";
import { prisma, type StaffRole } from "@gvidon/db";
import { ALL_PERMISSIONS, SYSTEM_ROLES, effectivePermissions, grantableBy, isPermission, normalizeRuPhone, type Permission } from "@gvidon/shared";

export const SYSTEM_ROLE_KEYS = Object.keys(SYSTEM_ROLES) as StaffRole[];

export type RoleError = "bad_permissions" | "restricted_permission" | "escalation" | "name_taken" | "not_found" | "user_not_found" | "last_admin" | "self_change";

/** Выгрузки и полные персональные данные — только через утверждённые системные роли, не галочками (рекомендация юриста, ФСТЭК № 21 УПД.5). */
export const isRestrictedForCustom = (p: string) => p.endsWith(".export") || p.endsWith(".pii") || p.endsWith(".all") || p.startsWith("roles.") || p.startsWith("audit.");

/** Сохранить свою роль. Выдать можно только те права, что есть у самого сотрудника. */
export async function saveCustomRole(granter: ReadonlySet<Permission>, input: { id?: string; name: string; permissions: string[] }): Promise<{ id: string } | { error: RoleError; missing?: string[] }> {
  const perms = [...new Set(input.permissions)];
  if (!perms.every(isPermission)) return { error: "bad_permissions" };
  if (perms.some(isRestrictedForCustom)) return { error: "restricted_permission" };
  const g = grantableBy(granter, perms);
  if (!g.ok) return { error: "escalation", missing: g.missing };
  // «смотреть» добавляется к любому действию раздела — храним явно, чтобы матрица читалась без догадок
  const full = [...effectivePermissions([], [perms])].sort((a, b) => ALL_PERMISSIONS.indexOf(a) - ALL_PERMISSIONS.indexOf(b));
  try {
    if (input.id) {
      const r = await prisma.staffCustomRole.updateMany({ where: { id: input.id }, data: { name: input.name, permissions: full } });
      return r.count ? { id: input.id } : { error: "not_found" };
    }
    const r = await prisma.staffCustomRole.create({ data: { name: input.name, permissions: full }, select: { id: true } });
    return r;
  } catch (e) {
    if (e instanceof Error && e.message.includes("Unique constraint")) return { error: "name_taken" };
    throw e;
  }
}

/**
 * Назначить сотруднику роли (полная замена набора). Нельзя: выдать права сверх своих,
 * снять последнего администратора, лишить самого себя права управлять ролями.
 */
export async function setStaffRoles(
  actor: { userId: string; perms: ReadonlySet<Permission> },
  input: { phone: string; systemRoles: StaffRole[]; customRoleIds: string[] },
): Promise<{ userId: string } | { error: RoleError; missing?: string[] }> {
  const phone = normalizeRuPhone(input.phone);
  const user = phone ? await prisma.user.findUnique({ where: { phone }, select: { id: true } }) : null;
  if (!user) return { error: "user_not_found" };
  const custom = await prisma.staffCustomRole.findMany({ where: { id: { in: input.customRoleIds } }, select: { id: true, permissions: true } });
  if (custom.length !== new Set(input.customRoleIds).size) return { error: "not_found" };
  const next = effectivePermissions(input.systemRoles, custom.map((c) => c.permissions));
  const g = grantableBy(actor.perms, [...next]);
  if (!g.ok) return { error: "escalation", missing: g.missing };
  // Тот, кто выдаёт права, не меняет свои (разделение полномочий) — свои роли меняет другой администратор
  if (user.id === actor.userId) return { error: "self_change" };
  return prisma.$transaction(async (tx) => {
    const wasAdmin = await tx.staffMember.count({ where: { userId: user.id, role: "admin" } });
    if (wasAdmin && !input.systemRoles.includes("admin")) {
      const admins = await tx.staffMember.count({ where: { role: "admin" } });
      if (admins <= 1) return { error: "last_admin" as const };
    }
    await tx.staffMember.deleteMany({ where: { userId: user.id } });
    await tx.staffCustomRoleMember.deleteMany({ where: { userId: user.id } });
    if (input.systemRoles.length) await tx.staffMember.createMany({ data: [...new Set(input.systemRoles)].map((role) => ({ userId: user.id, role })) });
    if (custom.length) await tx.staffCustomRoleMember.createMany({ data: custom.map((c) => ({ userId: user.id, roleId: c.id })) });
    return { userId: user.id };
  });
}

/** Сотрудники для экрана «Роли и доступы»: телефон маскируется, роли — названиями. */
export async function staffList() {
  const [sys, custom] = await Promise.all([
    prisma.staffMember.findMany({ select: { userId: true, role: true, user: { select: { name: true, phone: true } } } }),
    prisma.staffCustomRoleMember.findMany({ select: { userId: true, role: { select: { id: true, name: true } }, user: { select: { name: true, phone: true } } } }),
  ]);
  const by = new Map<string, { userId: string; name: string | null; phone: string; systemRoles: StaffRole[]; customRoles: { id: string; name: string }[] }>();
  for (const s of sys) {
    const e = by.get(s.userId) ?? { userId: s.userId, name: s.user.name, phone: s.user.phone, systemRoles: [], customRoles: [] };
    e.systemRoles.push(s.role);
    by.set(s.userId, e);
  }
  for (const c of custom) {
    const e = by.get(c.userId) ?? { userId: c.userId, name: c.user.name, phone: c.user.phone, systemRoles: [], customRoles: [] };
    e.customRoles.push(c.role);
    by.set(c.userId, e);
  }
  return [...by.values()];
}
