import { redirect } from "next/navigation";
import { prisma } from "@gvidon/db";
import { CabinetShell } from "@/components/cabinet/CabinetShell";
import { OnLineToggle } from "@/components/drivers/FeedActions";
import { feed, myTrips, requireDriver } from "@/server/drivers";
import { currentSession } from "@/server/session";

export const dynamic = "force-dynamic";

const STATUS: Record<string, string> = {
  pending: "Документы на проверке. Загрузите права, селфи с правами и справку — модератор проверит их и транспорт.",
  rejected: "Проверка не пройдена — исправьте документы по замечанию модератора на странице «Профиль и транспорт».",
};

/** Кабинет водителя по прототипам 8.x: колонка разделов, «на линии», приёмка ближайшего забора. */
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
  const [user, profile, items, trips] = await Promise.all([
    prisma.user.findUnique({ where: { id: session.userId }, select: { name: true } }),
    prisma.driverProfile.findUniqueOrThrow({ where: { userId: session.userId }, select: { cityName: true, radiusKm: true } }),
    feed(session.userId),
    myTrips(session.userId),
  ]);
  const active = trips.filter((t) => t.status === "assigned");
  const pickup = active.find((t) => t.leg === "pickup");
  return (
    <CabinetShell
      who={`Водитель · ${user?.name ?? ""}`}
      label="Кабинет водителя"
      nav={[
        { href: "/driver/profile", label: "Профиль и транспорт" },
        { href: "/driver", label: "Лента заказов", count: items.length || null, testId: "nav-feed" },
        { href: "/driver/trips", label: "Мои рейсы", count: active.length || null },
        ...(pickup ? [{ href: `/driver/trips/${pickup.orderId}`, label: `Забор ${pickup.number} · приёмка` }] : []),
        { href: "/driver/calendar", label: "Календарь и маршруты" },
        { href: "/driver/payouts", label: "Выплаты" },
        { href: "/driver/referral", label: "🎁 Пригласи клиента" },
        { href: "/legal/rules-driver", label: "Правила для водителей" },
      ]}
      footer={<OnLineToggle onLine={driver.onLine} verified={driver.status === "verified"} area={`${profile.cityName}, ${profile.radiusKm} км`} />}
      bottom={[{ href: "/account/chats?support=1", label: "Поддержка 24/7" }]}
      banner={
        STATUS[driver.status] ? (
          <p className="card" style={{ background: "#fbf3e0", borderColor: "#efdcae", color: "#7b5a12", fontWeight: 600 }} data-testid="driver-status">
            {STATUS[driver.status]}
          </p>
        ) : undefined
      }
    >
      {children}
    </CabinetShell>
  );
}
