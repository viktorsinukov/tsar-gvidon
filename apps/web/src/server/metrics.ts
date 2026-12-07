import "server-only";
import { headers } from "next/headers";
import { prisma } from "@gvidon/db";
import { buildFunnel, citySlug, isHumanAgent, mskDay, nearestCity, type ViewMetric } from "@gvidon/shared";

/**
 * Воронка без слежки (ТЗ 11): счётчик за московские сутки, без cookies, IP и идентификаторов.
 * Предзагрузки страниц и боты не считаются. Сбой счётчика не мешает странице.
 */
async function countable(): Promise<boolean> {
  const h = await headers();
  return !(h.get("next-router-prefetch") || h.get("purpose") === "prefetch" || !isHumanAgent(h.get("user-agent")));
}

/** Спрос: город (ближайший к адресу поиска) × дата доставки; отдельно — поиски без свободных бань. */
export async function trackDemand(point: { lat: number; lng: number } | null, deliveryAt: Date, found: number): Promise<void> {
  if (!point || !(await countable())) return;
  const city = nearestCity(point);
  if (!city) return;
  const day = mskDay(new Date());
  const wanted = mskDay(deliveryAt);
  const empty = found === 0 ? 1 : 0;
  await prisma.$executeRaw`
    INSERT INTO demand_stats (day, city, wanted, searches, empty) VALUES (${day}::date, ${citySlug(city.name)}, ${wanted}::date, 1, ${empty})
    ON CONFLICT (day, city, wanted) DO UPDATE SET searches = demand_stats.searches + 1, empty = demand_stats.empty + ${empty}`.catch(() => undefined);
}

export async function track(metric: ViewMetric): Promise<void> {
  if (!(await countable())) return;
  const day = mskDay(new Date());
  await prisma.$executeRaw`
    INSERT INTO daily_metrics (day, metric, value) VALUES (${day}::date, ${metric}, 1)
    ON CONFLICT (day, metric) DO UPDATE SET value = daily_metrics.value + 1`.catch(() => undefined);
}

const MSK = 3 * 3_600_000;

/** Воронка и причины потерь за последние N московских суток (включая сегодня). */
export async function funnelReport(days: number, now = new Date()) {
  const today = mskDay(now);
  const fromDay = mskDay(new Date(now.getTime() - (days - 1) * 86_400_000));
  const from = new Date(Date.parse(`${fromDay}T00:00:00Z`) - MSK);
  const views = await prisma.dailyMetric.groupBy({ by: ["metric"], where: { day: { gte: new Date(`${fromDay}T00:00:00Z`), lte: new Date(`${today}T00:00:00Z`) } }, _sum: { value: true } });
  const v = (m: string) => views.find((x) => x.metric === m)?._sum.value ?? 0;
  const orders = await prisma.order.findMany({
    where: { createdAt: { gte: from } },
    select: { status: true, events: { select: { toStatus: true, data: true } } },
  });
  const wasConfirmed = (o: (typeof orders)[number]) => o.events.some((e) => e.toStatus === "confirmed");
  const by = (o: (typeof orders)[number]) => ((o.events.find((e) => e.toStatus === o.status)?.data ?? {}) as { by?: string; reason?: string });
  const losses = {
    awaiting: orders.filter((o) => o.status === "awaiting_confirmation").length,
    timeout: orders.filter((o) => o.status === "breached" && !wasConfirmed(o)).length,
    rejected: orders.filter((o) => o.status === "cancelled" && !wasConfirmed(o) && by(o).by === "owner").length,
    clientCancelled: orders.filter((o) => o.status === "cancelled" && by(o).by !== "owner").length,
    breachedAfterConfirm: orders.filter((o) => o.status === "breached" && wasConfirmed(o)).length,
  };
  const daily = await prisma.dailyMetric.findMany({ where: { day: { gte: new Date(`${fromDay}T00:00:00Z`) } }, orderBy: { day: "desc" } });
  const perDay = new Map<string, Record<string, number>>();
  for (const d of daily) {
    const key = d.day.toISOString().slice(0, 10);
    perDay.set(key, { ...(perDay.get(key) ?? {}), [d.metric]: d.value });
  }
  return {
    fromDay,
    today,
    steps: buildFunnel({ search: v("search"), bath_view: v("bath_view"), checkout_view: v("checkout_view"), created: orders.length, confirmed: orders.filter(wasConfirmed).length, completed: orders.filter((o) => o.status === "completed").length }),
    losses,
    perDay: [...perDay.entries()],
  };
}
