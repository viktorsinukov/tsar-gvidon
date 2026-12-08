import Link from "next/link";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { adminNetworkAllowed, staffState } from "@/server/staff";

export const dynamic = "force-dynamic";

const NAV = [
  { href: "/admin", label: "Сводка" },
  { href: "/admin/moderation", label: "Модерация" },
  { href: "/admin/drivers", label: "Водители" },
  { href: "/admin/orders", label: "Заказы" },
  { href: "/admin/funnel", label: "Воронка" },
  { href: "/admin/disputes", label: "Споры" },
  { href: "/admin/reviews", label: "Отзывы" },
  { href: "/admin/payouts", label: "Выплаты" },
  { href: "/admin/users", label: "Пользователи" },
  { href: "/admin/leads", label: "Приглашения" },
  { href: "/admin/requests", label: "Заявки" },
  { href: "/admin/brand", label: "Фирменные допы" },
  { href: "/admin/audit", label: "Журнал действий" },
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
            {NAV.map((n) => (
              <Link key={n.href} href={n.href} className="btn inline-flex items-center hover:text-gold-soft">
                {n.label}
              </Link>
            ))}
          </nav>
          <span className="ml-auto text-xs text-paper/70" data-testid="staff-roles">
            {st.staffRoles.join(", ")}
          </span>
        </div>
      </header>
      <main className="mx-auto max-w-[1240px] px-6 py-8">{children}</main>
    </div>
  );
}
