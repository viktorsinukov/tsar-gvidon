import { redirect } from "next/navigation";
import { prisma } from "@gvidon/db";
import { ORDER_STATUS_TEXT, type OrderStatus } from "@gvidon/shared";
import { currentUser } from "@/server/auth";

export const dynamic = "force-dynamic";
export const metadata = { title: "Главная" };

/** Модули CRM по плану: этап 1 — контакты и воронки, 2 — задачи и история, 3 — единый ящик, 4 — автоматизации и отчёты, 5 — телефония. */
const MODULES = [
  { title: "Воронки и сделки", text: "Владельцы бань, корпоративные клиенты, сертификаты для компаний", stage: 1 },
  { title: "Контакты", text: "Карточка с историей заказов, звонков и переписки", stage: 1 },
  { title: "Задачи", text: "Напоминания и просроченные дела", stage: 2 },
  { title: "Входящие", text: "Чат сайта, Telegram и почта в одной ленте", stage: 3 },
  { title: "Автоматизации и отчёты", text: "Правила «если — то», конверсия, работа менеджеров", stage: 4 },
  { title: "Телефония", text: "Звонок из карточки, запись разговора", stage: 5 },
];

const rub = (k: number) => `${Math.round(k / 100).toLocaleString("ru-RU")} ₽`;

export default async function Home() {
  const user = await currentUser();
  if (!user) redirect("/login");
  // Только сводные цифры из представления без персональных данных
  const stats = await prisma.$queryRaw<{ status: string; orders: number; total_kopecks: bigint }[]>`
    SELECT status, sum(orders)::int AS orders, sum(total_kopecks)::bigint AS total_kopecks
    FROM crm_orders_daily_v WHERE day >= (now() AT TIME ZONE 'Europe/Moscow')::date - 30
    GROUP BY status ORDER BY orders DESC`;
  return (
    <>
      <header className="top">
        <span className="brand">Гвидон · CRM</span>
        <span className="who" data-testid="crm-user">
          {user.name ?? "Сотрудник"} · {user.roles.join(", ")}
        </span>
        <form action="/api/logout" method="post">
          <button type="submit">Выйти</button>
        </form>
      </header>
      <main>
        <h1>Добро пожаловать{user.name ? `, ${user.name.split(" ")[0]}` : ""}</h1>
        <p className="muted">CRM работает отдельно от сайта и видит только нужные данные. Модули появляются по этапам.</p>
        <div className="grid" data-testid="crm-modules">
          {MODULES.map((m) => (
            <div key={m.title} className="card">
              <h2>{m.title}</h2>
              <p className="muted">{m.text}</p>
              <span className="tag">этап {m.stage}</span>
            </div>
          ))}
        </div>
        <h2 style={{ color: "var(--navy)" }}>Заказы за 30 дней</h2>
        <table data-testid="crm-orders-stats">
          <thead>
            <tr>
              <th>Статус</th>
              <th>Заказов</th>
              <th>Сумма</th>
            </tr>
          </thead>
          <tbody>
            {stats.length === 0 ? (
              <tr>
                <td colSpan={3} className="muted">
                  Пока нет заказов
                </td>
              </tr>
            ) : (
              stats.map((s) => (
                <tr key={s.status}>
                  <td>{ORDER_STATUS_TEXT[s.status as OrderStatus] ?? s.status}</td>
                  <td>{s.orders}</td>
                  <td>{rub(Number(s.total_kopecks))}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </main>
    </>
  );
}
