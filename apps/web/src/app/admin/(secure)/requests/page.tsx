import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { prisma, type ServiceRequestStatus } from "@gvidon/db";
import { REQUEST_KIND_TEXT, REQUEST_STATUS_TEXT } from "@/server/serviceRequests";
import { requirePermission } from "@/server/staff";
import { RequestRowActions } from "./RequestsClient";

export const metadata: Metadata = { title: "Заявки: сертификаты и корпоративы" };

const STATUSES = Object.keys(REQUEST_STATUS_TEXT) as ServiceRequestStatus[];
const fmt = new Intl.DateTimeFormat("ru-RU", { timeZone: "Europe/Moscow", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

/** Заявки с публичных страниц «Сертификаты» и «Корпоративы»: перезвонить, отметить статус. */
export default async function RequestsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  if (!(await requirePermission(await headers(), "requests.view"))) notFound();
  const sp = await searchParams;
  const status = STATUSES.includes(sp.status as ServiceRequestStatus) ? (sp.status as ServiceRequestStatus) : undefined;
  const rows = await prisma.serviceRequest.findMany({
    where: status ? { status } : {},
    orderBy: { createdAt: "desc" },
    take: 100,
    select: { id: true, kind: true, name: true, phoneLast4: true, city: true, eventDate: true, guests: true, comment: true, status: true, note: true, createdAt: true },
  });
  return (
    <>
      <h1 className="font-display mb-2 text-3xl text-navy">Заявки: сертификаты и корпоративы</h1>
      <p className="mb-6 text-sm text-ink/70">Перезвонить в рабочее время. Номер открывается по кнопке, открытие пишется в журнал.</p>
      <nav className="mb-4 flex flex-wrap gap-2 text-sm">
        <a href="/admin/requests" className={`rounded-full border px-3 py-1 ${!status ? "border-navy bg-navy text-paper" : "border-navy/20"}`}>
          Все
        </a>
        {STATUSES.map((s) => (
          <a key={s} href={`/admin/requests?status=${s}`} className={`rounded-full border px-3 py-1 ${status === s ? "border-navy bg-navy text-paper" : "border-navy/20"}`}>
            {REQUEST_STATUS_TEXT[s]}
          </a>
        ))}
      </nav>
      {rows.length === 0 ? (
        <p className="text-ink/70" data-testid="requests-empty">
          Заявок нет.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm" data-testid="requests-table">
            <thead className="text-ink/70">
              <tr>
                <th className="py-2 pr-3">Когда</th>
                <th className="py-2 pr-3">Что</th>
                <th className="py-2 pr-3">Имя</th>
                <th className="py-2 pr-3">Детали</th>
                <th className="py-2 pr-3">Телефон</th>
                <th className="py-2 pr-3">Статус и заметка</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-t border-navy/10 align-top" data-testid="request-row">
                  <td className="py-2 pr-3 whitespace-nowrap">{fmt.format(r.createdAt)}</td>
                  <td className="py-2 pr-3">{REQUEST_KIND_TEXT[r.kind]}</td>
                  <td className="py-2 pr-3">{r.name}</td>
                  <td className="py-2 pr-3 text-ink/80">
                    {[r.city, r.eventDate, r.guests ? `${r.guests} гостей` : null].filter(Boolean).join(" · ")}
                    {r.comment && <div className="mt-1 text-ink/70">{r.comment}</div>}
                  </td>
                  <RequestRowActions id={r.id} last4={r.phoneLast4} status={r.status} note={r.note ?? ""} statuses={REQUEST_STATUS_TEXT} />
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
