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

/**
 * Счётчики копятся в памяти и пишутся в базу пачкой раз в несколько секунд:
 * в пик каждый просмотр не ждёт блокировки одной и той же строки «за сегодня».
 * При остановке экземпляра теряются максимум последние секунды — для воронки это допустимо.
 */
const viewBuf = new Map<string, number>(); // «день|метрика» → сколько
const demandBuf = new Map<string, { searches: number; empty: number }>(); // «день|город|дата» → сколько
const FLUSH_MS = 5_000;
let timer: ReturnType<typeof setTimeout> | null = null;
let buffered = 0;

function schedule() {
  buffered += 1;
  if (buffered >= 200) {
    void flushMetrics();
    return;
  }
  if (timer) return;
  timer = setTimeout(() => void flushMetrics(), FLUSH_MS);
  timer.unref?.();
}

/** Записать накопленные счётчики (перед отчётами — чтобы они видели всё до последнего просмотра). */
export async function flushMetrics(): Promise<void> {
  if (timer) clearTimeout(timer);
  timer = null;
  buffered = 0;
  const views = [...viewBuf.entries()];
  const demand = [...demandBuf.entries()];
  viewBuf.clear();
  demandBuf.clear();
  for (const [key, n] of views) {
    const [day, metric] = key.split("|");
    await prisma.$executeRaw`
      INSERT INTO daily_metrics (day, metric, value) VALUES (${day}::date, ${metric}, ${n})
      ON CONFLICT (day, metric) DO UPDATE SET value = daily_metrics.value + ${n}`.catch(() => undefined);
  }
  for (const [key, d] of demand) {
    const [day, city, wanted] = key.split("|");
    await prisma.$executeRaw`
      INSERT INTO demand_stats (day, city, wanted, searches, empty) VALUES (${day}::date, ${city}, ${wanted}::date, ${d.searches}, ${d.empty})
      ON CONFLICT (day, city, wanted) DO UPDATE SET searches = demand_stats.searches + ${d.searches}, empty = demand_stats.empty + ${d.empty}`.catch(() => undefined);
  }
}

/** Спрос: город (ближайший к адресу поиска) × дата доставки; отдельно — поиски без свободных бань. */
export async function trackDemand(point: { lat: number; lng: number } | null, deliveryAt: Date, found: number): Promise<void> {
  if (!point || !(await countable())) return;
  const city = nearestCity(point);
  if (!city) return;
  const key = `${mskDay(new Date())}|${citySlug(city.name)}|${mskDay(deliveryAt)}`;
  const d = demandBuf.get(key) ?? { searches: 0, empty: 0 };
  d.searches += 1;
  d.empty += found === 0 ? 1 : 0;
  demandBuf.set(key, d);
  schedule();
}

export async function track(metric: ViewMetric): Promise<void> {
  if (!(await countable())) return;
  const key = `${mskDay(new Date())}|${metric}`;
  viewBuf.set(key, (viewBuf.get(key) ?? 0) + 1);
  schedule();
}

const MSK = 3 * 3_600_000;

/** Воронка и причины потерь за последние N московских суток (включая сегодня). */
export async function funnelReport(days: number, now = new Date()) {
  await flushMetrics();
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
