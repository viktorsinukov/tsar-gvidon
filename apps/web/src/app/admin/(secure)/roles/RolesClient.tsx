"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, Notice } from "@/components/ui";

type SectionDef = { key: string; title: string; actions: { key: string; title: string }[] };
type Role = { id: string; name: string; permissions: string[]; members: number };

const ERRORS: Record<string, string> = {
  escalation: "Нельзя выдать права, которых нет у вас самих.",
  name_taken: "Роль с таким названием уже есть.",
  user_not_found: "Пользователь с таким телефоном не найден — сначала он должен войти на сайт.",
  last_admin: "Нельзя снять последнего администратора.",
  self_change: "Свои роли меняет другой администратор.",
  restricted_permission: "Выгрузки, полные персональные данные, роли и журнал выдаются только системной ролью.",
  not_found: "Роль не найдена — обновите страницу.",
  bad_permissions: "Неизвестное право.",
};

/** Своя роль: название и галочки «раздел × действие». */
export function CustomRoleEditor({ roles, sections, mine, restricted }: { roles: Role[]; sections: SectionDef[]; mine: string[]; restricted: string[] }) {
  const router = useRouter();
  const [edit, setEdit] = useState<{ id?: string; name: string; perms: Set<string> } | null>(null);
  const [msg, setMsg] = useState<{ kind: "error" | "success"; text: string } | null>(null);
  const blocked = new Set(restricted);
  const allowed = new Set(mine.filter((p) => !blocked.has(p)));

  async function save() {
    if (!edit) return;
    const r = await api<{ error?: string }>("/api/admin/roles", "POST", { ...(edit.id ? { id: edit.id } : {}), name: edit.name, permissions: [...edit.perms] });
    if (!r.ok) return setMsg({ kind: "error", text: ERRORS[r.data.error ?? ""] ?? "Не удалось сохранить роль." });
    setMsg({ kind: "success", text: "Роль сохранена." });
    setEdit(null);
    router.refresh();
  }
  async function remove(role: Role) {
    if (!window.confirm(`Удалить роль «${role.name}»? Сотрудники с ней (${role.members}) сразу потеряют её права.`)) return;
    const r = await api(`/api/admin/roles?id=${role.id}`, "DELETE");
    setMsg(r.ok ? { kind: "success", text: "Роль удалена." } : { kind: "error", text: "Не удалось удалить роль." });
    router.refresh();
  }

  return (
    <div className="mb-6 flex flex-col gap-3">
      <ul className="flex flex-wrap gap-2">
        {roles.map((r) => (
          <li key={r.id} className="flex items-center gap-2 rounded-full border border-navy/20 px-3 py-1 text-sm">
            <button type="button" data-testid="role-chip" className="btn text-navy underline-offset-2 hover:underline" onClick={() => setEdit({ id: r.id, name: r.name, perms: new Set(r.permissions) })}>
              {r.name}
            </button>
            <span className="text-ink/60">· {r.members}</span>
            <button type="button" data-testid="role-delete" aria-label={`Удалить роль ${r.name}`} className="btn text-red-700" onClick={() => remove(r)}>
              ×
            </button>
          </li>
        ))}
        <li>
          <button type="button" className="btn rounded-full border border-navy/30 px-4 text-navy" onClick={() => setEdit({ name: "", perms: new Set() })} data-testid="role-new">
            + Новая роль
          </button>
        </li>
      </ul>
      {edit && (
        <div className="rounded-2xl border border-navy/10 bg-white p-4" data-testid="role-editor">
          <label className="mb-3 flex flex-col gap-1 text-sm">
            <span className="font-medium">Название роли</span>
            <input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} className="btn max-w-sm rounded-xl border border-navy/20 px-3" placeholder="Например, старший продажник" />
          </label>
          <table className="w-full text-left text-sm">
            <tbody>
              {sections.map((s) => (
                <tr key={s.key} className="border-t border-navy/10">
                  <td className="py-2 pr-4">{s.title}</td>
                  {s.actions.map((a) => {
                    const p = `${s.key}.${a.key}`;
                    return (
                      <td key={p} className="py-2 pr-4">
                        <label className={`inline-flex items-center gap-1 ${allowed.has(p) ? "" : "opacity-40"}`} title={allowed.has(p) ? "" : blocked.has(p) ? "Только через системную роль" : "У вас самих нет этого права"}>
                          <input
                            type="checkbox"
                            disabled={!allowed.has(p)}
                            checked={edit.perms.has(p)}
                            onChange={(e) => {
                              const next = new Set(edit.perms);
                              if (e.target.checked) next.add(p);
                              else next.delete(p);
                              setEdit({ ...edit, perms: next });
                            }}
                          />
                          {a.title}
                        </label>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          <div className="mt-3 flex gap-2">
            <button type="button" data-testid="role-save" className="btn rounded-full bg-navy px-4 text-paper" disabled={edit.name.trim().length < 2} onClick={save}>
              Сохранить роль
            </button>
            <button type="button" className="btn rounded-full border border-navy/30 px-4 text-navy" onClick={() => setEdit(null)}>
              Отмена
            </button>
          </div>
        </div>
      )}
      {msg && (
        <Notice kind={msg.kind} testId="roles-message">
          {msg.text}
        </Notice>
      )}
    </div>
  );
}

/** Назначение ролей сотруднику по телефону (полная замена набора). */
export function StaffRolesForm({ systemRoles, customRoles }: { systemRoles: { key: string; title: string }[]; customRoles: { id: string; name: string }[] }) {
  const router = useRouter();
  const [phone, setPhone] = useState("");
  const [sys, setSys] = useState<Set<string>>(new Set());
  const [cus, setCus] = useState<Set<string>>(new Set());
  const [msg, setMsg] = useState<{ kind: "error" | "success"; text: string } | null>(null);
  const toggle = (set: Set<string>, v: string, on: boolean) => {
    const n = new Set(set);
    if (on) n.add(v);
    else n.delete(v);
    return n;
  };
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-navy/10 bg-white p-4" data-testid="staff-form">
      <p className="text-sm font-medium">Назначить роли сотруднику</p>
      <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+7 999 123-45-67" aria-label="Телефон сотрудника" className="btn max-w-xs rounded-xl border border-navy/20 px-3" />
      <div className="flex flex-wrap gap-3 text-sm">
        {systemRoles.map((r) => (
          <label key={r.key} className="inline-flex items-center gap-1">
            <input type="checkbox" checked={sys.has(r.key)} onChange={(e) => setSys(toggle(sys, r.key, e.target.checked))} />
            {r.title}
          </label>
        ))}
        {customRoles.map((r) => (
          <label key={r.id} className="inline-flex items-center gap-1">
            <input type="checkbox" checked={cus.has(r.id)} onChange={(e) => setCus(toggle(cus, r.id, e.target.checked))} />
            {r.name}
          </label>
        ))}
      </div>
      <p className="text-xs text-ink/70">Набор заменяется целиком. Без отмеченных ролей сотрудник теряет доступ к админке. Вход — только с кодом из приложения-аутентификатора.</p>
      <div>
        <button
          type="button"
          className="btn rounded-full bg-navy px-4 text-paper"
          disabled={phone.trim().length < 10}
          onClick={async () => {
            const r = await api<{ error?: string }>("/api/admin/staff", "POST", { phone, systemRoles: [...sys], customRoleIds: [...cus] });
            if (!r.ok) return setMsg({ kind: "error", text: ERRORS[r.data.error ?? ""] ?? "Не удалось назначить роли." });
            setMsg({ kind: "success", text: "Роли назначены." });
            router.refresh();
          }}
        >
          Сохранить
        </button>
      </div>
      {msg && (
        <Notice kind={msg.kind} testId="staff-message">
          {msg.text}
        </Notice>
      )}
    </div>
  );
}
