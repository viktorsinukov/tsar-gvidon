import Link from "next/link";
import type { CrmUser } from "@/server/auth";
import { overdueCount } from "@/server/tasks";
import { waitingCount } from "@/server/inbox";
import { syncAutomation } from "@/server/automation";
import { canReports } from "@/server/reports";
import { telephonyEnabled } from "@/server/telephony";
import { LiveCalls } from "./LiveCalls";

/** Шапка CRM: разделы, счётчик просроченных задач, кто вошёл, выход. */
export async function Shell({ user, children }: { user: CrmUser; children: React.ReactNode }) {
  const deals = user.perms.has("crm.view");
  // Сверка с сайтом (автоэтапы сделок) — не чаще раза в минуту на процесс
  if (deals) await syncAutomation();
  const inbox = user.perms.has("inbox.view");
  const reports = canReports(user);
  const [overdue, waiting] = await Promise.all([deals ? overdueCount(user) : 0, inbox ? waitingCount() : 0]);
  return (
    <>
      <header className="top">
        <span className="brand">Гвидон · CRM</span>
        <nav className="nav">
          <Link href="/">Главная</Link>
          {inbox && (
            <Link href="/inbox">
              Входящие
              {waiting > 0 && (
                <span className="badge" data-testid="inbox-badge" aria-label={`ждут ответа: ${waiting}`}>
                  {waiting}
                </span>
              )}
            </Link>
          )}
          {deals && <Link href="/deals">Сделки</Link>}
          {deals && <Link href="/contacts">Контакты</Link>}
          {deals && (
          <Link href="/tasks">
            Задачи
            {overdue > 0 && (
              <span className="badge" data-testid="overdue-badge" aria-label={`просрочено: ${overdue}`}>
                {overdue}
              </span>
            )}
          </Link>
          )}
          {deals && <Link href="/calls">Звонки</Link>}
          {reports && <Link href="/reports">Отчёты</Link>}
        </nav>
        <span className="who" data-testid="crm-user">
          {user.name ?? "Сотрудник"} · {user.roles.join(", ")}
        </span>
        <form action="/api/logout" method="post">
          <button type="submit">Выйти</button>
        </form>
      </header>
      {deals && telephonyEnabled() && <LiveCalls />}
      <main>{children}</main>
    </>
  );
}

export const ERRORS: Record<string, string> = {
  forbidden: "Недостаточно прав для этого действия.",
  not_found: "Запись не найдена или недоступна вашей роли.",
  bad_phone: "Телефон не похож на российский номер.",
  no_consent: "Укажите основание: согласие на обработку данных или откуда взят деловой контакт.",
  contact_exists: "Контакт с таким телефоном уже есть.",
  bad_stage: "Такого этапа нет в этой воронке.",
  bad_reason: "Выберите причину проигрыша из списка.",
  closed: "Сделка уже закрыта.",
  no_extension: "Укажите свой внутренний номер на странице «Звонки».",
  telephony_off: "Телефония ещё не подключена.",
  provider_error: "Оператор телефонии не ответил. Попробуйте ещё раз.",
  extension_taken: "Этот внутренний номер уже у другого сотрудника.",
  bad_input: "Проверьте поля формы.",
};

export function ErrorNote({ code }: { code?: string }) {
  if (!code) return null;
  return (
    <p className="error" role="alert" data-testid="crm-error">
      {ERRORS[code] ?? "Не получилось. Попробуйте ещё раз."}
    </p>
  );
}

export const rub = (k: number | null) => (k === null ? "—" : `${Math.round(k / 100).toLocaleString("ru-RU")} ₽`);
export const when = (d: Date) => d.toLocaleString("ru-RU", { timeZone: "Europe/Moscow", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
