import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@gvidon/db";
import { requireDriver } from "@/server/drivers";
import { currentSession } from "@/server/session";

export const dynamic = "force-dynamic";

const NAV = [
  { href: "/driver", label: "Лента" },
  { href: "/driver/trips", label: "Мои рейсы" },
  { href: "/driver/calendar", label: "Календарь" },
  { href: "/driver/vehicles", label: "Транспорт" },
  { href: "/driver/profile", label: "Документы" },
  { href: "/driver/payouts", label: "Выплаты" },
  { href: "/driver/referral", label: "Пригласить" },
];

const STATUS: Record<string, string> = {
  pending: "Документы на проверке. Загрузите права, селфи с правами и справку — модератор проверит их и транспорт.",
  rejected: "Проверка не пройдена — исправьте документы по замечанию модератора на странице «Документы».",
};

export default async function DriverLayout({ children }: { children: React.ReactNode }) {
  const session = await currentSession();
  if (!session) redirect("/login?next=/driver");
  const driver = await requireDriver();
  if (!driver) {
    const p = await prisma.driverProfile.findUnique({ where: { userId: session.userId }, select: { status: true, moderationNote: true } });
    if (!p) redirect("/become-driver");
    return (
      <main className="mx-auto max-w-lg px-6 py-12" data-testid="driver-blocked">
        <h1 className="font-display mb-3 text-3xl text-navy">Кабинет водителя заблокирован</h1>
        <p className="text-ink/70">{p.moderationNote ?? "Обратитесь в поддержку."} Начисленные выплаты сохраняются.</p>
      </main>
    );
  }
  return (
    <div className="min-h-dvh">
      <header className="bg-navy text-paper">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-6 px-6 py-3">
          <Link href="/driver" className="font-display text-lg">
            Гвидон · водитель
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
      {STATUS[driver.status] && (
        <div className="bg-amber-50 text-amber-900">
          <p className="mx-auto max-w-6xl px-6 py-2 text-sm" data-testid="driver-status">
            {STATUS[driver.status]}
          </p>
        </div>
      )}
      <main className="mx-auto max-w-6xl px-6 py-8">{children}</main>
    </div>
  );
}
