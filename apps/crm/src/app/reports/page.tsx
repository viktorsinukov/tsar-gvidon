import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/server/auth";
import { staffNames } from "@/server/crm";
import { canReports, managersReport, pipelineReport, supportReport } from "@/server/reports";
import { Shell, rub } from "@/components/Shell";

export const dynamic = "force-dynamic";
export const metadata = { title: "Отчёты" };

const PERIODS = [7, 30, 90, 365];
const mins = (m: number | null) => (m === null ? "—" : m < 60 ? `${Math.round(m)} мин` : `${(m / 60).toFixed(1)} ч`);

/** Отчёты: воронки, причины проигрыша, менеджеры, скорость ответа поддержки. */
export default async function Reports({ searchParams }: { searchParams: Promise<{ d?: string }> }) {
  const u = await currentUser();
  if (!u) redirect("/login");
  if (!canReports(u)) redirect("/");
  const { d } = await searchParams;
  const days = PERIODS.includes(Number(d)) ? Number(d) : 30;
  const [pipes, managers, support, names] = await Promise.all([pipelineReport(days), managersReport(days), supportReport(days), staffNames()]);
  return (
    <Shell user={u}>
      <h1>Отчёты</h1>
      <nav className="tabs" aria-label="Период">
        {PERIODS.map((p) => (
          <Link key={p} href={`/reports?d=${p}`} aria-current={p === days ? "page" : undefined}>
            {p} дней
          </Link>
        ))}
      </nav>

      {pipes.map((p) => (
        <section key={p.key} data-testid={`report-${p.key}`}>
          <h2>{p.name}</h2>
          <p className="muted">
            Сделок за период: {p.total} · в работе {p.open} · выиграно {p.won} ({rub(p.wonKopecks)}) · проиграно {p.lost}
          </p>
          <table>
            <thead>
              <tr>
                <th>Этап</th>
                <th>Дошли</th>
                <th>Конверсия</th>
              </tr>
            </thead>
            <tbody>
              {p.stages.map((s) => (
                <tr key={s.name}>
                  <td>{s.name}</td>
                  <td>{s.reached}</td>
                  <td>
                    <span className="bar-cell" style={{ width: `${Math.max(2, s.pct)}%` }} aria-hidden="true" /> {s.pct}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {p.reasons.length > 0 && (
            <p className="muted" data-testid={`reasons-${p.key}`}>
              Причины проигрыша: {p.reasons.map(([r, n]) => `${r} — ${n}`).join("; ")}
            </p>
          )}
        </section>
      ))}

      <h2>Менеджеры</h2>
      <table data-testid="report-managers">
        <thead>
          <tr>
            <th>Сотрудник</th>
            <th>В работе</th>
            <th>Выиграно</th>
            <th>Проиграно</th>
            <th>Сумма выигранных</th>
            <th>Просроченные задачи</th>
          </tr>
        </thead>
        <tbody>
          {managers.map((m) => (
            <tr key={m.userId}>
              <td>{names.get(m.userId) ?? "—"}</td>
              <td>{m.open}</td>
              <td>{m.won}</td>
              <td>{m.lost}</td>
              <td>{rub(m.wonKopecks)}</td>
              <td className={m.overdue ? "late" : ""}>{m.overdue}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2>Поддержка</h2>
      <dl className="facts" data-testid="report-support">
        <dt>Вопросов</dt>
        <dd>{support.questions}</dd>
        <dt>С ответом</dt>
        <dd>{support.answered}</dd>
        <dt>Первый ответ, медиана</dt>
        <dd>{mins(support.median_min)}</dd>
        <dt>Первый ответ, 9 из 10 быстрее</dt>
        <dd>{mins(support.p90_min)}</dd>
        <dt>Ждут ответа дольше часа</dt>
        <dd className={support.waiting_hour ? "late" : ""}>{support.waiting_hour}</dd>
      </dl>
    </Shell>
  );
}
