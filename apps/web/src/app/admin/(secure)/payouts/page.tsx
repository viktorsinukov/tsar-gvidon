import type { Metadata } from "next";
import { prisma } from "@gvidon/db";
import { lastClosedPeriod, periodByIndex, maskPhone } from "@gvidon/shared";
import { dt, rub } from "@/lib/format";
import { BuildRegistry, MarkPaid } from "./PayoutsClient";
import { guardPage } from "@/server/staff";

export const metadata: Metadata = { title: "Реестр выплат" };

/** Реестр выплат раз в 14 дней (ТЗ 11, финансы). */
export default async function AdminPayouts({ searchParams }: { searchParams: Promise<{ period?: string }> }) {
  await guardPage("payouts.view");
  const closed = lastClosedPeriod(new Date());
  const raw = Number((await searchParams).period);
  const index = Number.isInteger(raw) && raw >= 0 && raw <= closed.index ? raw : closed.index;
  const period = periodByIndex(index);
  const payouts = await prisma.payout.findMany({ where: { periodIndex: index }, orderBy: { total: "desc" } });
  const users = await prisma.user.findMany({ where: { id: { in: payouts.map((p) => p.recipientId) } }, select: { id: true, phone: true, name: true } });
  const byId = new Map(users.map((u) => [u.id, u]));
  const openCount = await prisma.ledgerEntry.count({ where: { payoutId: null, createdAt: { lt: period.end } } });
  const total = payouts.reduce((s, p) => s + Number(p.total), 0);

  return (
    <>
      <h1 className="font-display mb-2 text-3xl text-navy">Реестр выплат</h1>
      <nav className="mb-4 flex flex-wrap gap-2 text-sm">
        {[0, 1, 2, 3].map((d) => closed.index - d).filter((i) => i >= 0).map((i) => (
          <a key={i} href={`/admin/payouts?period=${i}`} className={`rounded-full border px-3 py-1 ${i === index ? "border-navy bg-navy text-paper" : "border-navy/20"}`}>
            {dt(periodByIndex(i).start).split(",").slice(0, 2).join(",")} — {dt(new Date(periodByIndex(i).end.getTime() - 60_000)).split(",").slice(0, 2).join(",")}
          </a>
        ))}
      </nav>
      <div className="mb-6 flex flex-wrap items-center gap-4 rounded-xl bg-paper p-4 text-sm">
        <span>Не вошедших в выплаты проводок до конца периода: {openCount}</span>
        <BuildRegistry periodIndex={index} />
        <a href={`/api/admin/payouts/csv?period=${index}`} className="btn inline-flex items-center rounded-full border border-navy/30 px-4 text-navy">
          Выгрузить CSV
        </a>
        <a href={`/api/admin/payouts/bank?period=${index}`} className="btn inline-flex items-center rounded-full border border-navy/30 px-4 text-navy" title="Файл «1С: Клиент-банк» для интернет-банка платформы">
          Платёжки для банка
        </a>
        <a href={`/api/admin/payouts/bank?period=${index}&check=1`} className="text-navy underline">
          проверить реквизиты
        </a>
        <span className="ml-auto font-semibold">Итого к выплате: {rub(total)}</span>
      </div>
      <div className="overflow-x-auto">
      <table className="w-full text-left text-sm" data-testid="payouts">
        <thead className="text-ink/70">
          <tr>
            <th className="py-2 pr-4 font-medium">Получатель</th>
            <th className="py-2 pr-4 font-medium">Начислено</th>
            <th className="py-2 pr-4 font-medium">Удержано</th>
            <th className="py-2 pr-4 font-medium">К выплате</th>
            <th className="py-2 font-medium">Статус</th>
          </tr>
        </thead>
        <tbody>
          {payouts.map((p) => {
            const u = byId.get(p.recipientId);
            return (
              <tr key={p.id} className="border-t border-navy/10">
                <td className="py-2 pr-4">
                  {u?.name ?? "—"} <span className="font-mono text-xs text-ink/70">{u ? maskPhone(u.phone) : ""}</span>
                </td>
                <td className="py-2 pr-4">{rub(Number(p.accrued))}</td>
                <td className="py-2 pr-4">{rub(Number(p.withheld))}</td>
                <td className="py-2 pr-4 font-medium">{rub(Number(p.total))}</td>
                <td className="py-2">{p.status === "paid" ? `выплачено ${p.paidAt ? dt(p.paidAt) : ""}` : <MarkPaid id={p.id} />}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
        </div>
    </>
  );
}
