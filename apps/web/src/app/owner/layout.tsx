import Link from "next/link";
import { redirect } from "next/navigation";
import { currentSession } from "@/server/session";
import { requireOwner } from "@/server/owner";

export const dynamic = "force-dynamic";

const NAV = [
  { href: "/owner", label: "Сводка" },
  { href: "/owner/orders", label: "Заявки" },
  { href: "/owner/baths", label: "Мои бани" },
  { href: "/owner/calendar", label: "Календарь" },
  { href: "/owner/extras", label: "Допы" },
  { href: "/owner/reviews", label: "Отзывы" },
  { href: "/owner/payouts", label: "Выплаты" },
  { href: "/owner/services", label: "Услуги" },
  { href: "/owner/demand", label: "Спрос" },
  { href: "/owner/referral", label: "Пригласить" },
];

export default async function OwnerLayout({ children }: { children: React.ReactNode }) {
  const session = await currentSession();
  if (!session) redirect("/login");
  const owner = await requireOwner();
  if (!owner) redirect("/become-owner");
  return (
    <div className="min-h-dvh">
      <header className="bg-navy text-paper">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-6 px-6 py-3">
          <Link href="/owner" className="font-display text-lg">
            Гвидон · владелец
          </Link>
          <nav className="flex flex-wrap gap-4 text-sm">
            {NAV.map((n) => (
              <Link key={n.href} href={n.href} className="btn inline-flex items-center hover:text-gold-soft">
                {n.label}
              </Link>
            ))}
          </nav>
          <Link href="/account" className="ml-auto text-sm text-paper/80 hover:text-gold-soft">
            Профиль
          </Link>
        </div>
      </header>
      {owner.partnerStatus === "pending" && (
        <div className="bg-amber-50 text-amber-900">
          <p className="mx-auto max-w-6xl px-6 py-2 text-sm">Профиль на проверке: модератор проверит данные вместе с первой баней.</p>
        </div>
      )}
      <main className="mx-auto max-w-6xl px-6 py-8">{children}</main>
    </div>
  );
}
