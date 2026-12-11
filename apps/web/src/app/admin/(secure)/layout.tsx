import Link from "next/link";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { SYSTEM_ROLES, type Permission } from "@gvidon/shared";
import { env } from "@/server/env";
import { adminNetworkAllowed, staffState } from "@/server/staff";

export const dynamic = "force-dynamic";

/** Меню показывает только разделы, на которые у сотрудника есть право «смотреть». */
const NAV: { href: string; label: string; perm: Permission | null }[] = [
  { href: "/admin", label: "Сводка", perm: null },
  { href: "/admin/moderation", label: "Модерация", perm: "moderation.view" },
  { href: "/admin/drivers", label: "Водители", perm: "moderation.view" },
  { href: "/admin/orders", label: "Заказы", perm: "orders.view" },
  { href: "/admin/funnel", label: "Воронка", perm: "funnel.view" },
  { href: "/admin/disputes", label: "Споры", perm: "disputes.view" },
  { href: "/admin/reviews", label: "Отзывы", perm: "reviews.view" },
  { href: "/admin/payouts", label: "Выплаты", perm: "payouts.view" },
  { href: "/admin/users", label: "Пользователи", perm: "users.view" },
  { href: "/admin/leads", label: "Приглашения", perm: "leads.view" },
  { href: "/admin/ads", label: "Реклама", perm: "ads.view" },
  { href: "/admin/course", label: "Курс", perm: "course.view" },
  { href: "/admin/requests", label: "Заявки", perm: "requests.view" },
  { href: "/admin/brand", label: "Фирменные допы", perm: "brand.view" },
  { href: "/admin/roles", label: "Роли и доступы", perm: "roles.view" },
  { href: "/admin/audit", label: "Журнал действий", perm: "audit.view" },
];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  if (!adminNetworkAllowed(await headers())) notFound();
  const st = await staffState();
  if (st.kind === "anonymous") redirect("/login");
  if (st.kind === "not_staff") notFound();
  if (st.kind === "needs_setup") redirect("/admin/2fa/setup");
  if (st.kind === "needs_code") redirect("/admin/2fa");

  return (
    <div className="min-h-dvh bg-white">
      <header className="bg-navy text-paper">
        <div className="mx-auto flex max-w-[1240px] flex-wrap items-center gap-6 px-6 py-3">
          <span className="font-display text-lg">Гвидон · админка</span>
          <nav className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            {NAV.filter((n) => !n.perm || st.perms.has(n.perm)).map((n) => (
              <Link key={n.href} href={n.href} className="btn inline-flex items-center hover:text-gold-soft">
                {n.label}
              </Link>
            ))}
            {env().CRM_ORIGIN && (st.perms.has("crm.view") || st.perms.has("inbox.view")) && (
              <a href="/api/admin/crm" className="btn inline-flex items-center font-semibold text-gold-soft hover:text-paper" data-testid="open-crm">
                CRM →
              </a>
            )}
          </nav>
          <span className="ml-auto text-xs text-paper/70" data-testid="staff-roles">
            {[...st.staffRoles.map((r) => SYSTEM_ROLES[r].title), ...st.customRoles].join(", ")}
          </span>
        </div>
      </header>
      <main className="mx-auto max-w-[1240px] px-6 py-8">{children}</main>
    </div>
  );
}
