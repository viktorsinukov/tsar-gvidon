import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { requirePermission } from "@/server/staff";
import { prisma, type LeadStatus, type Prisma } from "@gvidon/db";
import { LEAD_STATUS_TEXT, leadStats } from "@/server/leads";
import { LeadImport, LeadRowActions } from "./LeadsClient";

export const metadata: Metadata = { title: "Владельцы: приглашения" };

const STATUSES = Object.keys(LEAD_STATUS_TEXT) as LeadStatus[];

/** База потенциальных владельцев: персональные приглашения и статусы (ТЗ 13). */
export default async function LeadsPage({ searchParams }: { searchParams: Promise<{ status?: string; city?: string; page?: string }> }) {
  if (!(await requirePermission(await headers(), "leads.view"))) notFound();
  const sp = await searchParams;
  const status = STATUSES.includes(sp.status as LeadStatus) ? (sp.status as LeadStatus) : undefined;
  const city = (sp.city ?? "").trim().slice(0, 80);
  const page = Math.max(1, Math.min(1000, Number(sp.page) || 1));
  const where: Prisma.OwnerLeadWhereInput = { ...(status ? { status } : {}), ...(city ? { city: { contains: city, mode: "insensitive" } } : {}) };
  const [stats, leads, total] = await Promise.all([
    leadStats(),
    prisma.ownerLead.findMany({ where, orderBy: [{ updatedAt: "desc" }], skip: (page - 1) * 50, take: 50, select: { id: true, phoneLast4: true, name: true, city: true, source: true, link: true, status: true, note: true, userId: true, invitedAt: true } }),
    prisma.ownerLead.count({ where }),
  ]);
  const published = new Set(
    (await prisma.bath.findMany({ where: { ownerId: { in: leads.map((l) => l.userId).filter((x): x is string => !!x) }, status: "published" }, select: { ownerId: true } })).map((b) => b.ownerId),
  );
  const q = (s?: string) => `/admin/leads?${new URLSearchParams({ ...(s ? { status: s } : {}), ...(city ? { city } : {}) }).toString()}`;
  return (
    <>
      <h1 className="font-display mb-2 text-3xl text-navy">Владельцы: приглашения</h1>
      <p className="mb-6 text-sm text-ink/70">Только персональные письма и звонки — без массовых рассылок (38-ФЗ). «Не беспокоить» — номер больше не выдаётся.</p>
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-6" data-testid="lead-stats">
        <Stat label="Всего" value={stats.total} />
        <Stat label="Новые" value={stats.by.new ?? 0} />
        <Stat label="Приглашены" value={stats.by.invited ?? 0} />
        <Stat label="Зарегистрировались" value={stats.by.registered ?? 0} />
        <Stat label="Подключены (баня опубликована)" value={stats.connected} testId="lead-connected" />
        <Stat label="Отказ / не беспокоить" value={(stats.by.declined ?? 0) + (stats.by.do_not_contact ?? 0)} />
      </div>
      <LeadImport />
      <form className="mb-4 mt-6 flex flex-wrap items-center gap-2 text-sm" action="/admin/leads">
        <a href={q()} className={`rounded-full border px-3 py-1 ${!status ? "border-navy bg-navy text-paper" : "border-navy/20"}`}>
          Все
        </a>
        {STATUSES.map((s) => (
          <a key={s} href={q(s)} className={`rounded-full border px-3 py-1 ${status === s ? "border-navy bg-navy text-paper" : "border-navy/20"}`}>
            {LEAD_STATUS_TEXT[s]}
          </a>
        ))}
        {status && <input type="hidden" name="status" value={status} />}
        <input name="city" defaultValue={city} placeholder="Город" aria-label="Город" className="btn ml-auto rounded-xl border border-navy/20 px-3" />
        <button type="submit" className="btn rounded-full border border-navy/30 px-4 text-navy">
          Найти
        </button>
      </form>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm" data-testid="leads-table">
          <thead className="text-ink/70">
            <tr>
              <th className="py-2 pr-3 font-medium">Имя</th>
              <th className="py-2 pr-3 font-medium">Город</th>
              <th className="py-2 pr-3 font-medium">Источник</th>
              <th className="py-2 pr-3 font-medium">Телефон</th>
              <th className="py-2 pr-3 font-medium">Статус</th>
              <th className="py-2 font-medium">Заметка</th>
            </tr>
          </thead>
          <tbody>
            {leads.map((l) => (
              <tr key={l.id} className="border-t border-navy/10 align-top" data-testid="lead-row">
                <td className="py-2 pr-3">
                  {l.name ?? "—"}
                  {l.link && (
                    <a href={l.link} target="_blank" rel="noopener noreferrer nofollow" className="ml-1 text-navy underline">
                      объявление
                    </a>
                  )}
                </td>
                <td className="py-2 pr-3">{l.city ?? "—"}</td>
                <td className="py-2 pr-3">{l.source ?? "—"}</td>
                <LeadRowActions id={l.id} last4={l.phoneLast4} status={l.status} note={l.note ?? ""} connected={!!l.userId && published.has(l.userId)} statuses={LEAD_STATUS_TEXT} />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <nav className="mt-4 flex gap-3 text-sm">
        {page > 1 && <a href={`${q(status)}&page=${page - 1}`}>← Назад</a>}
        <span className="text-ink/70">
          {total === 0 ? "Ничего не найдено" : `${(page - 1) * 50 + 1}–${Math.min(page * 50, total)} из ${total}`}
        </span>
        {page * 50 < total && <a href={`${q(status)}&page=${page + 1}`}>Дальше →</a>}
      </nav>
    </>
  );
}

function Stat({ label, value, testId }: { label: string; value: number; testId?: string }) {
  return (
    <div className="rounded-xl bg-paper p-3" data-testid={testId}>
      <p className="text-xs text-ink/70">{label}</p>
      <p className="text-2xl font-semibold text-navy">{value.toLocaleString("ru-RU")}</p>
    </div>
  );
}
