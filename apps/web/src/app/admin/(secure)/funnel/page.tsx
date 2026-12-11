import type { Metadata } from "next";
import { funnelReport } from "@/server/metrics";
import { guardPage } from "@/server/staff";
import { returningReport } from "@/server/marketing";

export const metadata: Metadata = { title: "Воронка" };

const LOSSES: Record<string, string> = {
  awaiting: "Ждут ответа владельца",
  timeout: "Владелец не ответил за 10 минут",
  rejected: "Отклонены владельцем",
  clientCancelled: "Отменены клиентом",
  breachedAfterConfirm: "Сорваны после подтверждения",
};

/** Воронка: где уходят клиенты (ТЗ 11). Без персональных данных. */
export default async function FunnelPage({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  await guardPage("funnel.view");
  const days = (await searchParams).days === "30" ? 30 : (await searchParams).days === "1" ? 1 : 7;
  const [r, back] = await Promise.all([funnelReport(days), returningReport()]);
  const max = Math.max(1, ...r.steps.map((s) => s.value));
  return (
    <>
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <h1 className="font-display text-3xl text-navy">Воронка</h1>
        <nav className="flex gap-2 text-sm">
          {[1, 7, 30].map((d) => (
            <a key={d} href={`/admin/funnel?days=${d}`} className={`rounded-full border px-3 py-1 ${d === days ? "border-navy bg-navy text-paper" : "border-navy/20"}`}>
              {d === 1 ? "Сегодня" : `${d} дней`}
            </a>
          ))}
        </nav>
        <span className="text-sm text-ink/70">
          {r.fromDay} — {r.today}, московское время
        </span>
      </div>
      <ol className="mb-10 flex flex-col gap-2" data-testid="funnel">
        {r.steps.map((s) => (
          <li key={s.key} className="grid grid-cols-[minmax(0,9rem)_1fr_3.5rem_3.5rem] items-center gap-2 text-sm sm:grid-cols-[14rem_1fr_6rem_6rem] sm:gap-3" data-testid={`funnel-${s.key}`}>
            <span>{s.label}</span>
            <span className="h-6 rounded bg-paper">
              <span className="block h-6 rounded bg-navy" style={{ width: `${(s.value / max) * 100}%` }} />
            </span>
            <span className="text-right font-semibold" data-testid="value">
              {s.value.toLocaleString("ru-RU")}
            </span>
            <span className="text-right text-ink/70">{s.fromPrev === null ? "" : `${s.fromPrev.toLocaleString("ru-RU")} %`}</span>
          </li>
        ))}
      </ol>
      <h2 className="mb-3 text-xl font-semibold text-navy">Где теряем заявки</h2>
      <ul className="mb-10 grid gap-2 sm:grid-cols-2" data-testid="losses">
        {Object.entries(r.losses).map(([k, n]) => (
          <li key={k} className="flex justify-between rounded-xl bg-paper px-4 py-3 text-sm">
            <span>{LOSSES[k]}</span>
            <b>{n}</b>
          </li>
        ))}
      </ul>
      <h2 className="mb-3 text-xl font-semibold text-navy">Повторные заказы</h2>
      <ul className="mb-10 grid gap-2 sm:grid-cols-2" data-testid="returning">
        <li className="flex justify-between rounded-xl bg-paper px-4 py-3 text-sm">
          <span>Клиентов с завершённым заказом</span>
          <b>{back.clients}</b>
        </li>
        <li className="flex justify-between rounded-xl bg-paper px-4 py-3 text-sm">
          <span>Из них вернулись (2 заказа и больше)</span>
          <b data-testid="returning-share">
            {back.returning} · {Math.round(back.share * 100)} %
          </b>
        </li>
        <li className="flex justify-between rounded-xl bg-paper px-4 py-3 text-sm">
          <span>Согласны получать акции и напоминания</span>
          <b>{back.consents}</b>
        </li>
        <li className="flex justify-between rounded-xl bg-paper px-4 py-3 text-sm">
          <span>Отправлено напоминаний «пора снова в баню»</span>
          <b>{back.reminded}</b>
        </li>
      </ul>
      <h2 className="mb-3 text-xl font-semibold text-navy">По дням</h2>
      <div className="overflow-x-auto">
      <table className="w-full max-w-xl text-left text-sm">
        <thead className="text-ink/70">
          <tr>
            <th className="py-1 font-medium">День</th>
            <th className="py-1 font-medium">Поиски</th>
            <th className="py-1 font-medium">Карточки</th>
            <th className="py-1 font-medium">Оформление</th>
          </tr>
        </thead>
        <tbody>
          {r.perDay.map(([day, m]) => (
            <tr key={day} className="border-t border-navy/10">
              <td className="py-1">{day}</td>
              <td>{m.search ?? 0}</td>
              <td>{m.bath_view ?? 0}</td>
              <td>{m.checkout_view ?? 0}</td>
            </tr>
          ))}
        </tbody>
      </table>
        </div>
      <p className="mt-6 text-xs text-ink/70">Просмотры считаются без cookies и идентификаторов: только количество за сутки, без ботов и предзагрузок.</p>
    </>
  );
}
