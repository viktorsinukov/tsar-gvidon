import "server-only";
import { prisma } from "@gvidon/db";
import type { CrmUser } from "./auth";

/**
 * Отчёты видят руководитель (все записи) и аналитика (выгрузка отчётов); продажник со своей воронкой — нет:
 * в отчёте цифры всех менеджеров. Только сводные цифры, без персональных данных.
 */
export const canReports = (u: CrmUser) => u.perms.has("crm.all") || u.perms.has("funnel.export");

/** Воронки: сколько сделок дошло до каждого этапа, итоги и причины проигрыша. */
export async function pipelineReport(days: number) {
  const since = new Date(Date.now() - days * 86_400_000);
  const pipelines = await prisma.crmPipeline.findMany({ orderBy: { sort: "asc" }, include: { stages: { orderBy: { sort: "asc" } } } });
  const deals = await prisma.crmDeal.findMany({ where: { createdAt: { gte: since } }, select: { pipelineId: true, status: true, lostReason: true, amountKopecks: true, stage: { select: { sort: true } } } });
  return pipelines.map((p) => {
    const ds = deals.filter((d) => d.pipelineId === p.id);
    const total = ds.length;
    const won = ds.filter((d) => d.status === "won");
    const lost = ds.filter((d) => d.status === "lost");
    const reasons = new Map<string, number>();
    for (const d of lost) reasons.set(d.lostReason ?? "без причины", (reasons.get(d.lostReason ?? "без причины") ?? 0) + 1);
    return {
      name: p.name,
      key: p.key,
      total,
      open: ds.filter((d) => d.status === "open").length,
      won: won.length,
      lost: lost.length,
      wonKopecks: won.reduce((s, d) => s + (d.amountKopecks ?? 0), 0),
      // Дошли до этапа: сделка на этом этапе или дальше (выигранные — до конца воронки)
      stages: p.stages.map((s) => {
        const reached = ds.filter((d) => d.status === "won" || d.stage.sort >= s.sort).length;
        return { name: s.name, reached, pct: total ? Math.round((reached / total) * 100) : 0 };
      }),
      reasons: [...reasons.entries()].sort((a, b) => b[1] - a[1]),
    };
  });
}

/** Менеджеры: сделки в работе, выигранные, проигранные, сумма выигранных и просроченные задачи. */
export async function managersReport(days: number) {
  const since = new Date(Date.now() - days * 86_400_000);
  const [deals, overdue] = await Promise.all([
    prisma.crmDeal.groupBy({ by: ["ownerId", "status"], where: { OR: [{ status: "open" }, { closedAt: { gte: since } }] }, _count: { _all: true }, _sum: { amountKopecks: true } }),
    prisma.crmTask.groupBy({ by: ["assigneeId"], where: { doneAt: null, dueAt: { lt: new Date() } }, _count: { _all: true } }),
  ]);
  const by = new Map<string, { open: number; won: number; lost: number; wonKopecks: number; overdue: number }>();
  const row = (id: string) => by.get(id) ?? by.set(id, { open: 0, won: 0, lost: 0, wonKopecks: 0, overdue: 0 }).get(id)!;
  for (const d of deals) {
    const r = row(d.ownerId);
    r[d.status] += d._count._all;
    if (d.status === "won") r.wonKopecks += d._sum.amountKopecks ?? 0;
  }
  for (const t of overdue) row(t.assigneeId).overdue += t._count._all;
  return [...by.entries()].map(([userId, r]) => ({ userId, ...r })).sort((a, b) => b.wonKopecks - a.wonKopecks || b.open - a.open);
}

/** Поддержка: сколько вопросов, сколько с ответом, медиана и 90-й процентиль первого ответа, кто ждёт дольше часа. */
export async function supportReport(days: number) {
  const rows = await prisma.$queryRaw<{ questions: number; answered: number; median_min: number | null; p90_min: number | null; waiting_hour: number }[]>`
    WITH m AS (
      SELECT thread_id, author_kind, created_at,
             LAG(author_kind) OVER (PARTITION BY thread_id ORDER BY created_at) AS prev
      FROM crm_support_messages_v
      WHERE created_at > now() - make_interval(days => ${days}::int)
    ), q AS (
      SELECT thread_id, created_at FROM m WHERE author_kind = 'user' AND prev IS DISTINCT FROM 'user'
    ), r AS (
      SELECT q.created_at,
             (SELECT min(s.created_at) FROM crm_support_messages_v s WHERE s.thread_id = q.thread_id AND s.author_kind = 'staff' AND s.created_at > q.created_at) AS answered
      FROM q
    )
    SELECT count(*)::int AS questions,
           count(answered)::int AS answered,
           (percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM answered - created_at) / 60) FILTER (WHERE answered IS NOT NULL))::float AS median_min,
           (percentile_cont(0.9) WITHIN GROUP (ORDER BY extract(epoch FROM answered - created_at) / 60) FILTER (WHERE answered IS NOT NULL))::float AS p90_min,
           count(*) FILTER (WHERE answered IS NULL AND created_at < now() - interval '1 hour')::int AS waiting_hour
    FROM r`;
  return rows[0] ?? { questions: 0, answered: 0, median_min: null, p90_min: null, waiting_hour: 0 };
}
