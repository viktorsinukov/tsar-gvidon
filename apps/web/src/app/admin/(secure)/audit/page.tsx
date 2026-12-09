import type { Metadata } from "next";
import { prisma } from "@gvidon/db";
import { guardPage } from "@/server/staff";

export const metadata: Metadata = { title: "Журнал действий" };

const LABELS: Record<string, string> = {
  "auth.login": "Вход",
  "auth.register": "Регистрация",
  "admin.2fa.secret_created": "2FA: создан секрет",
  "admin.2fa.confirmed": "2FA: подключено",
  "admin.2fa.ok": "2FA: вход в админку",
  "admin.2fa.fail": "2FA: неверный код",
  "admin.users.view": "Просмотр пользователей",
  "staff.grant": "Выдана роль сотрудника",
  "staff.revoke": "Отозвана роль сотрудника",
  "media.upload": "Загрузка файла",
  "media.delete": "Удаление файла",
  "partner.onboard": "Подключение партнёра",
  "bath.submit": "Баня отправлена на модерацию",
  "moderation.bath.view": "Просмотр бани модератором",
  "moderation.bath.approve": "Баня опубликована",
  "moderation.bath.reject": "Баня отклонена",
  "order.create": "Заявка создана",
  "order.confirm": "Заявка подтверждена",
  "order.reject": "Заявка отклонена владельцем",
  "order.cancel": "Заказ отменён клиентом",
  "act.sign": "Акт подписан клиентом",
  "act.dispute": "Акт оспорен",
  "moderation.review.hide": "Отзыв скрыт",
  "moderation.review.show": "Отзыв возвращён",
  "tariff.switch": "Смена тарифа",
  "tariff.brand_request": "Заявка на тариф «Бренд»",
  "service.on": "Подключена услуга",
  "service.off": "Отключена услуга",
  "payouts.build": "Сформирован реестр выплат",
  "payouts.paid": "Выплата отмечена выплаченной",
  "payouts.export": "Выгрузка реестра выплат",
};

export default async function AuditPage() {
  await guardPage("audit.view");
  const rows = await prisma.auditLog.findMany({ orderBy: { id: "desc" }, take: 200 });
  return (
    <>
      <h1 className="font-display mb-2 text-3xl text-navy">Журнал действий</h1>
      <p className="mb-6 text-sm text-ink/70">Записи нельзя изменить или удалить — это запрещено на уровне базы.</p>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm" data-testid="audit-table">
          <thead className="text-ink/70">
            <tr>
              <th className="py-2 pr-4 font-medium">Время (МСК)</th>
              <th className="py-2 pr-4 font-medium">Действие</th>
              <th className="py-2 pr-4 font-medium">Объект</th>
              <th className="py-2 font-medium">Кто</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id.toString()} className="border-t border-navy/10">
                <td className="py-2 pr-4 whitespace-nowrap">{r.createdAt.toLocaleString("ru-RU", { timeZone: "Europe/Moscow" })}</td>
                <td className="py-2 pr-4">{LABELS[r.action] ?? r.action}</td>
                <td className="py-2 pr-4 font-mono text-xs">
                  {r.entityType}
                  {r.entityId ? `:${r.entityId.slice(0, 8)}` : ""}
                </td>
                <td className="py-2 font-mono text-xs">{r.actorId ? r.actorId.slice(0, 8) : "система"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
