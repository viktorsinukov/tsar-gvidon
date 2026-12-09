import type { Metadata } from "next";
import { prisma } from "@gvidon/db";
import { ACTIONS, ALL_PERMISSIONS, SECTIONS, SECTION_ACTIONS, SYSTEM_ROLES, maskName, maskPhone, type Action, type Section } from "@gvidon/shared";
import { SYSTEM_ROLE_KEYS, isRestrictedForCustom, staffList } from "@/server/roles";
import { guardPage } from "@/server/staff";
import { CustomRoleEditor, StaffRolesForm } from "./RolesClient";

export const metadata: Metadata = { title: "Роли и доступы" };

const SHORT: Record<Action, string> = { view: "С", edit: "И", export: "В", pii: "Д", all: "Р" };

/** Матрица прав: системные роли, свои роли из галочек и назначение ролей сотрудникам. */
export default async function RolesPage() {
  const st = await guardPage("roles.view");
  const canEdit = st.perms.has("roles.edit");
  const seePii = st.perms.has("users.pii");
  const [custom, staff] = await Promise.all([prisma.staffCustomRole.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, permissions: true, _count: { select: { members: true } } } }), staffList()]);
  const sections = Object.keys(SECTIONS) as Section[];
  const roleCols = [...SYSTEM_ROLE_KEYS.map((k) => ({ key: k as string, title: SYSTEM_ROLES[k].title, perms: new Set<string>(SYSTEM_ROLES[k].permissions) })), ...custom.map((c) => ({ key: c.id, title: c.name, perms: new Set(c.permissions) }))];

  return (
    <>
      <h1 className="font-display mb-2 text-3xl text-navy">Роли и доступы</h1>
      <p className="mb-6 text-sm text-ink/70">
        С — смотреть, И — менять, В — выгружать, Д — персональные данные без маскировки, Р — все записи раздела, а не только свои. Сотрудник видит в меню только свои разделы; каждая смена ролей, выгрузка и просмотр документов записываются в журнал. Выгрузки и полные персональные данные выдаются только системной ролью, свои роли меняет другой администратор.
      </p>

      <div className="mb-10 overflow-x-auto">
        <table className="w-full text-left text-xs" data-testid="roles-matrix">
          <thead className="text-ink/70">
            <tr>
              <th className="py-2 pr-3">Раздел</th>
              {roleCols.map((r) => (
                <th key={r.key} className="px-2 py-2 font-medium">
                  {r.title}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sections.map((s) => (
              <tr key={s} className="border-t border-navy/10">
                <td className="py-2 pr-3 text-sm">{SECTIONS[s]}</td>
                {roleCols.map((r) => {
                  const acts = SECTION_ACTIONS[s].filter((a) => r.perms.has(`${s}.${a}`));
                  return (
                    <td key={r.key} className="px-2 py-2 font-mono" title={acts.map((a) => ACTIONS[a]).join(", ")}>
                      {acts.length ? acts.map((a) => SHORT[a]).join("") : "—"}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2 className="font-display mb-3 text-xl text-navy">Свои роли</h2>
      {canEdit ? (
        <CustomRoleEditor roles={custom.map((c) => ({ id: c.id, name: c.name, permissions: c.permissions, members: c._count.members }))} sections={sections.map((s) => ({ key: s, title: SECTIONS[s], actions: SECTION_ACTIONS[s].map((a) => ({ key: a, title: ACTIONS[a] })) }))} mine={[...st.perms]} restricted={ALL_PERMISSIONS.filter(isRestrictedForCustom)} />
      ) : (
        <p className="mb-6 text-sm text-ink/70">Создавать роли может только сотрудник с правом «Роли и доступы — менять».</p>
      )}

      <h2 className="font-display mb-3 mt-10 text-xl text-navy">Сотрудники</h2>
      <div className="mb-6 overflow-x-auto">
        <table className="w-full text-left text-sm" data-testid="staff-table">
          <thead className="text-ink/70">
            <tr>
              <th className="py-2 pr-4">Сотрудник</th>
              <th className="py-2 pr-4">Телефон</th>
              <th className="py-2">Роли</th>
            </tr>
          </thead>
          <tbody>
            {staff.map((m) => (
              <tr key={m.userId} className="border-t border-navy/10">
                <td className="py-2 pr-4">{seePii ? (m.name ?? "—") : maskName(m.name) || "—"}</td>
                <td className="py-2 pr-4 font-mono">{seePii ? m.phone : maskPhone(m.phone)}</td>
                <td className="py-2">{[...m.systemRoles.map((r) => SYSTEM_ROLES[r].title), ...m.customRoles.map((c) => c.name)].join(", ")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {canEdit && <StaffRolesForm systemRoles={SYSTEM_ROLE_KEYS.map((k) => ({ key: k, title: SYSTEM_ROLES[k].title }))} customRoles={custom.map((c) => ({ id: c.id, name: c.name }))} />}
    </>
  );
}
