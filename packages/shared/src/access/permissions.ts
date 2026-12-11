/**
 * Права сотрудников: раздел × действие. Одна матрица для админки сайта и CRM.
 * view — видеть раздел; edit — менять; export — выгружать файлы; pii — видеть персональные данные полностью
 * (без него телефоны и имена маскируются); all — все записи раздела, а не только свои (CRM: сделки и контакты,
 * где сотрудник ответственный). Администратор получает всё.
 */
export const SECTIONS = {
  orders: "Заказы",
  payouts: "Выплаты и платёжки",
  users: "Клиенты и владельцы",
  disputes: "Споры и возвраты",
  moderation: "Объявления и водители",
  reviews: "Отзывы",
  funnel: "Отчёты и воронка",
  leads: "Приглашения владельцев",
  ads: "Рекламные ссылки",
  course: "Курс «Как приглашать»",
  requests: "Заявки с сайта",
  brand: "Фирменные допы и закупки",
  settings: "Настройки",
  crm: "CRM: воронки и сделки",
  inbox: "CRM: входящие (поддержка)",
  roles: "Роли и доступы",
  audit: "Журнал действий",
} as const;
export type Section = keyof typeof SECTIONS;

export const ACTIONS = { view: "смотреть", edit: "менять", export: "выгружать", pii: "персональные данные", all: "все записи, не только свои" } as const;
export type Action = keyof typeof ACTIONS;
export type Permission = `${Section}.${Action}`;

/** Какие действия вообще имеют смысл в разделе (остальные в интерфейсе не показываем). */
export const SECTION_ACTIONS: Record<Section, readonly Action[]> = {
  orders: ["view", "edit", "export", "pii"],
  payouts: ["view", "edit", "export", "pii"],
  users: ["view", "edit", "export", "pii"],
  disputes: ["view", "edit", "pii"],
  moderation: ["view", "edit", "pii"],
  reviews: ["view", "edit"],
  funnel: ["view", "export"],
  leads: ["view", "edit", "export", "pii"],
  ads: ["view", "edit"],
  course: ["view", "edit"],
  requests: ["view", "edit", "pii"],
  brand: ["view", "edit"],
  settings: ["view", "edit"],
  crm: ["view", "edit", "export", "pii", "all"],
  inbox: ["view", "edit"],
  roles: ["view", "edit"],
  audit: ["view", "export"],
};

export const ALL_PERMISSIONS: readonly Permission[] = (Object.keys(SECTION_ACTIONS) as Section[]).flatMap((s) =>
  SECTION_ACTIONS[s].map((a) => `${s}.${a}` as Permission),
);

export function isPermission(p: string): p is Permission {
  return (ALL_PERMISSIONS as readonly string[]).includes(p);
}

/** Системные роли (StaffRole в базе) — фиксированные наборы; свои роли собираются галочками. */
export const SYSTEM_ROLES = {
  admin: { title: "Администратор", permissions: ALL_PERMISSIONS },
  finance: {
    title: "Бухгалтерия",
    permissions: ["orders.view", "payouts.view", "payouts.edit", "payouts.export", "payouts.pii", "users.view", "disputes.view", "disputes.edit", "funnel.view", "funnel.export", "settings.view", "brand.view"],
  },
  sales: { title: "Продажи", permissions: ["crm.view", "crm.edit", "crm.pii", "leads.view", "leads.edit", "leads.pii", "requests.view", "requests.edit", "requests.pii", "users.view", "funnel.view"] },
  call_center: { title: "Колл-центр", permissions: ["inbox.view", "inbox.edit", "crm.view", "crm.edit", "crm.pii", "orders.view", "orders.pii", "users.view", "users.pii", "requests.view", "requests.pii"] },
  support: {
    title: "Поддержка",
    permissions: ["inbox.view", "inbox.edit", "orders.view", "orders.edit", "orders.pii", "users.view", "users.pii", "disputes.view", "disputes.edit", "disputes.pii", "reviews.view", "reviews.edit", "requests.view", "requests.edit", "requests.pii", "leads.view", "leads.edit", "leads.pii"],
  },
  analyst: { title: "Аналитика", permissions: ["orders.view", "payouts.view", "users.view", "funnel.view", "funnel.export", "crm.view", "reviews.view"] },
  marketing: { title: "Маркетинг", permissions: ["funnel.view", "reviews.view", "moderation.view", "crm.view", "ads.view", "ads.edit", "course.view", "course.edit"] },
  procurement: { title: "Закупки", permissions: ["brand.view", "brand.edit"] },
  privacy: { title: "Ответственный за ПД", permissions: ["audit.view", "audit.export", "roles.view", "funnel.view"] },
  moderator: { title: "Модерация", permissions: ["moderation.view", "moderation.edit", "moderation.pii", "reviews.view", "reviews.edit"] },
} as const satisfies Record<string, { title: string; permissions: readonly Permission[] }>;
export type SystemRole = keyof typeof SYSTEM_ROLES;

/** Итоговые права сотрудника: объединение системных ролей и своих ролей. Неизвестные строки отбрасываются. */
export function effectivePermissions(systemRoles: readonly string[], customRolePermissions: readonly (readonly string[])[] = []): Set<Permission> {
  const out = new Set<Permission>();
  for (const r of systemRoles) {
    const def = (SYSTEM_ROLES as Record<string, { permissions: readonly Permission[] }>)[r];
    def?.permissions.forEach((p) => out.add(p));
  }
  for (const list of customRolePermissions) for (const p of list) if (isPermission(p)) out.add(p);
  // Без права «смотреть» остальные действия раздела бессмысленны — добавляем его автоматически
  for (const p of [...out]) out.add(`${p.split(".")[0]}.view` as Permission);
  return out;
}

export function can(perms: ReadonlySet<string>, p: Permission): boolean {
  return perms.has(p);
}

/** Нельзя выдать права, которых нет у самого выдающего (защита от повышения привилегий). */
export function grantableBy(granter: ReadonlySet<string>, requested: readonly string[]): { ok: true } | { ok: false; missing: string[] } {
  const missing = requested.filter((p) => !granter.has(p));
  return missing.length ? { ok: false, missing } : { ok: true };
}

/** Маскирование для тех, у кого нет права *.pii (телефон — maskPhone из contacts/phone): «Иван П.», «i***@mail.ru» */
export function maskName(name: string | null | undefined): string {
  if (!name) return "";
  const [first, ...rest] = name.trim().split(/\s+/);
  return rest.length ? `${first} ${rest.map((w) => `${w[0]}.`).join(" ")}` : (first ?? "");
}
export function maskEmail(email: string | null | undefined): string {
  if (!email) return "";
  const [u, d] = email.split("@");
  return d ? `${(u ?? "").slice(0, 1)}***@${d}` : "***";
}
