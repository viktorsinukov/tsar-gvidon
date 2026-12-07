import type { Metadata } from "next";
import Link from "next/link";
import { SERVICES, formatRub } from "@gvidon/shared";
import { demandActive, demandReport } from "@/server/demand";
import { requireOwner } from "@/server/owner";

export const metadata: Metadata = { title: "Анализ спроса" };

const dayLabel = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("ru-RU", { weekday: "short", day: "numeric", month: "short" });

/** Анализ спроса (платная услуга): когда и где ищут бани, где клиенты не нашли свободную. */
export default async function DemandPage() {
  const owner = await requireOwner();
  if (!owner) return null;
  const active = await demandActive(owner.session.userId);
  const r = await demandReport(owner.session.userId);

  if (!active) {
    return (
      <div className="max-w-2xl">
        <h1 className="font-display mb-3 text-3xl text-navy">Анализ спроса</h1>
        <p className="mb-4 text-ink/80" data-testid="demand-teaser">
          {r.totals.searches > 0
            ? `На ближайшие 30 дней в ваших городах уже искали баню ${r.totals.searches} раз${r.totals.empty ? `, и ${r.totals.empty} раз клиенты не нашли свободную` : ""}.`
            : "Узнайте, на какие даты и в каких городах ищут бани, и где клиенты не находят свободную."}
        </p>
        <ul className="mb-6 list-inside list-disc text-sm text-ink/80">
          <li>Спрос по дням на 30 дней вперёд и «горячие» даты</li>
          <li>Сколько раз клиенты не нашли ни одной свободной бани</li>
          <li>Подсказка: высокий спрос, а у вас есть свободная баня</li>
        </ul>
        <Link href="/owner/services" className="btn inline-flex items-center rounded-full bg-navy px-5 text-paper" data-testid="demand-enable">
          Подключить за {formatRub(SERVICES.demand.price)} в месяц
        </Link>
      </div>
    );
  }

  const max = Math.max(1, ...r.days.map((d) => d.searches));
  const chances = r.days.filter((d) => d.hot && d.free);
  return (
    <>
      <h1 className="font-display mb-2 text-3xl text-navy">Анализ спроса</h1>
      <p className="mb-6 text-sm text-ink/70">
        Города: {r.cities.length ? r.cities.join(", ") : "добавьте стоянку и зону доставки бани"}. Считаются поиски за последние 60 дней на ближайшие 30 — без данных клиентов.
      </p>
      <div className="mb-6 grid grid-cols-3 gap-3">
        <div className="rounded-xl bg-paper p-4">
          <p className="text-sm text-ink/60">Поисков на 30 дней</p>
          <p className="text-3xl font-semibold text-navy" data-testid="demand-searches">
            {r.totals.searches}
          </p>
        </div>
        <div className="rounded-xl bg-paper p-4">
          <p className="text-sm text-ink/60">Не нашли свободную баню</p>
          <p className="text-3xl font-semibold text-red-800" data-testid="demand-empty">
            {r.totals.empty}
          </p>
        </div>
        <div className="rounded-xl bg-paper p-4">
          <p className="text-sm text-ink/60">Горячих дат, где вы свободны</p>
          <p className="text-3xl font-semibold text-emerald-800">{chances.length}</p>
        </div>
      </div>
      {chances.length > 0 && (
        <section className="mb-6 rounded-2xl border-2 border-emerald-300 bg-emerald-50 p-4" data-testid="demand-chances">
          <h2 className="mb-1 font-semibold text-navy">Высокий спрос, а у вас свободно</h2>
          <p className="mb-2 text-sm text-ink/70">Подумайте о скидке или поднимите баню в поиске на эти даты.</p>
          <p className="text-sm">{chances.map((d) => dayLabel(d.date)).join(" · ")}</p>
        </section>
      )}
      <h2 className="mb-2 text-lg font-semibold text-navy">По дням</h2>
      <ol className="mb-8 flex flex-col gap-1" data-testid="demand-days">
        {r.days.map((d) => (
          <li key={d.date} className="grid grid-cols-[7rem_1fr_4rem_6rem] items-center gap-3 text-sm" data-testid="demand-day" data-date={d.date}>
            <span className={d.hot ? "font-semibold text-navy" : ""}>{dayLabel(d.date)}</span>
            <span className="h-4 rounded bg-paper">
              <span className={`block h-4 rounded ${d.empty ? "bg-red-400" : "bg-navy"}`} style={{ width: `${(d.searches / max) * 100}%` }} />
            </span>
            <span className="text-right" data-testid="count">
              {d.searches}
            </span>
            <span className={`text-right text-xs ${d.free ? "text-emerald-800" : "text-ink/50"}`}>{d.free ? "свободно" : "занято"}</span>
          </li>
        ))}
      </ol>
      {r.byCity.length > 0 && (
        <>
          <h2 className="mb-2 text-lg font-semibold text-navy">По городам</h2>
          <ul className="grid gap-2 sm:grid-cols-2">
            {r.byCity.map((c) => (
              <li key={c.city} className="flex justify-between rounded-xl bg-paper px-4 py-2 text-sm">
                <span>{r.cityName(c.city)}</span>
                <span>
                  {c.searches} поисков{c.empty ? `, не нашли — ${c.empty}` : ""}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
