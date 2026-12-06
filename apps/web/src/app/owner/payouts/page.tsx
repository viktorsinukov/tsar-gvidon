import type { Metadata } from "next";
import { prisma } from "@gvidon/db";
import { periodOf, type LedgerKind } from "@gvidon/shared";
import { KIND_LABELS, statement } from "@/server/ledger";
import { requireOwner } from "@/server/owner";
import { dt, rub } from "@/lib/format";

export const metadata: Metadata = { title: "Выплаты" };

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const msk = (d: string) => new Date(`${d}T00:00:00+03:00`);
const toDate = (d: Date) => new Date(d.getTime() + 3 * 3_600_000).toISOString().slice(0, 10);

/** Выплаты владельца (ТЗ 4.7): фильтры по периоду и виду, «начислено / удержано / итого», история выплат. */
export default async function OwnerPayouts({ searchParams }: { searchParams: Promise<{ from?: string; to?: string; kind?: string }> }) {
  const owner = await requireOwner();
  if (!owner) return null;
  const sp = await searchParams;
  const current = periodOf(new Date());
  const from = sp.from && DATE.test(sp.from) ? msk(sp.from) : new Date(current.start.getTime() - 28 * 86_400_000);
  const to = sp.to && DATE.test(sp.to) ? new Date(msk(sp.to).getTime() + 86_400_000) : new Date(Date.now() + 86_400_000);
  const kind = sp.kind && sp.kind in KIND_LABELS ? (sp.kind as LedgerKind) : undefined;
  const [{ rows, summary }, payouts] = await Promise.all([
    statement(owner.session.userId, from, to, kind),
    prisma.payout.findMany({ where: { recipientId: owner.session.userId }, orderBy: { periodIndex: "desc" }, take: 26 }),
  ]);
  const minus = new Set<LedgerKind>(["penalty", "commission", "subscription", "driver_counter_price"]);

  return (
    <>
      <h1 className="font-display mb-2 text-3xl text-navy">Выплаты</h1>
      <p className="mb-6 rounded-lg bg-paper px-3 py-2 text-sm text-ink/70">
        Выплаты — раз в 14 дней по завершённым заказам. Текущий период: {dt(current.start)} — {dt(new Date(current.end.getTime() - 60_000))}. До запуска онлайн-оплаты начисления носят информационный характер.
      </p>

      <form method="get" className="mb-6 flex flex-wrap items-end gap-3 text-sm" aria-label="Фильтры выплат">
        <label className="flex flex-col gap-1">
          <span className="font-medium">С</span>
          <input type="date" name="from" defaultValue={toDate(from)} className="btn rounded-xl border border-navy/20 bg-white px-3" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-medium">По</span>
          <input type="date" name="to" defaultValue={toDate(new Date(to.getTime() - 86_400_000))} className="btn rounded-xl border border-navy/20 bg-white px-3" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-medium">Вид</span>
          <select name="kind" defaultValue={kind ?? ""} className="btn rounded-xl border border-navy/20 bg-white px-3">
            <option value="">Все</option>
            {Object.entries(KIND_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className="btn rounded-full bg-navy px-5 font-medium text-paper">
          Показать
        </button>
      </form>

      <section className="mb-6 grid grid-cols-3 gap-3" data-testid="payout-summary">
        <div className="rounded-xl bg-paper p-4">
          <p className="text-sm text-ink/60">Начислено</p>
          <p className="text-2xl font-semibold text-navy" data-testid="sum-accrued">
            {rub(summary.accrued)}
          </p>
        </div>
        <div className="rounded-xl bg-paper p-4">
          <p className="text-sm text-ink/60">Удержано</p>
          <p className="text-2xl font-semibold text-navy" data-testid="sum-withheld">
            {rub(summary.withheld)}
          </p>
        </div>
        <div className="rounded-xl bg-paper p-4">
          <p className="text-sm text-ink/60">Итого</p>
          <p className="text-2xl font-semibold text-navy" data-testid="sum-total">
            {rub(summary.total)}
          </p>
        </div>
      </section>

      <table className="mb-10 w-full text-left text-sm" data-testid="ledger-rows">
        <thead className="text-ink/60">
          <tr>
            <th className="py-2 pr-4 font-medium">Дата</th>
            <th className="py-2 pr-4 font-medium">Вид</th>
            <th className="py-2 pr-4 font-medium">Сумма</th>
            <th className="py-2 font-medium">Выплата</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="border-t border-navy/10">
              <td className="py-2 pr-4">{dt(r.createdAt)}</td>
              <td className="py-2 pr-4">{KIND_LABELS[r.kind]}</td>
              <td className={`py-2 pr-4 ${minus.has(r.kind) ? "text-red-800" : ""}`}>
                {minus.has(r.kind) ? "−" : "+"}
                {rub(r.amount)}
              </td>
              <td className="py-2">{r.payoutId ? "в выплате" : "ожидает"}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2 className="mb-3 text-lg font-semibold text-navy">История выплат</h2>
      {payouts.length === 0 ? (
        <p className="text-sm text-ink/70">Выплат пока не было.</p>
      ) : (
        <ul className="flex flex-col gap-2 text-sm" data-testid="payout-history">
          {payouts.map((p) => (
            <li key={p.id} className="flex flex-wrap gap-3 rounded-lg border border-navy/10 px-3 py-2">
              <span>
                {dt(p.periodStart)} — {dt(new Date(p.periodEnd.getTime() - 60_000))}
              </span>
              <span className="font-medium">{rub(Number(p.total))}</span>
              <span className="ml-auto">{p.status === "paid" ? `выплачено ${p.paidAt ? dt(p.paidAt) : ""}` : "к выплате"}</span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
