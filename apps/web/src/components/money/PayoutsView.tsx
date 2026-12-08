import { prisma } from "@gvidon/db";
import { periodOf, type LedgerKind } from "@gvidon/shared";
import { KIND_LABELS, statement } from "@/server/ledger";
import { payoutDetails } from "@/server/payoutDetails";
import { dayMon, rub } from "@/lib/format";
import { PayoutDetailsForm } from "./PayoutDetailsForm";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const msk = (d: string) => new Date(`${d}T00:00:00+03:00`);
const toDate = (d: Date) => new Date(d.getTime() + 3 * 3_600_000).toISOString().slice(0, 10);
const MINUS = new Set<LedgerKind>(["penalty", "commission", "subscription", "driver_counter_price"]);

export type PayoutParams = { from?: string; to?: string; kind?: string };

function plural(n: number, one: string, few: string, many: string) {
  const m10 = n % 10;
  const m100 = n % 100;
  return m10 === 1 && m100 !== 11 ? one : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? few : many;
}

/**
 * Выплаты партнёра (прототипы «5.5 Выплаты» владельца и «8.x Выплаты» водителя, ТЗ 4.7):
 * ближайшая выплата, начислено и удержано за период, выплачено за год, таблица по заказам, реквизиты, акт сверки.
 */
export async function PayoutsView({ userId, sp, lead, role }: { userId: string; sp: PayoutParams; lead: string; role: "owner" | "driver" | "bather" }) {
  const now = new Date();
  const current = periodOf(now);
  const from = sp.from && DATE.test(sp.from) ? msk(sp.from) : new Date(current.start.getTime() - 28 * 86_400_000);
  const to = sp.to && DATE.test(sp.to) ? new Date(msk(sp.to).getTime() + 86_400_000) : new Date(now.getTime() + 86_400_000);
  const kind = sp.kind && sp.kind in KIND_LABELS ? (sp.kind as LedgerKind) : undefined;
  const yearStart = new Date(Date.UTC(new Date(now.getTime() + 3 * 3_600_000).getUTCFullYear(), 0, 1) - 3 * 3_600_000);
  const [{ rows, summary }, payouts, unpaid, details] = await Promise.all([
    statement(userId, from, to, kind),
    prisma.payout.findMany({ where: { recipientId: userId }, orderBy: { periodIndex: "desc" }, take: 26 }),
    prisma.ledgerEntry.findMany({ where: { recipientId: userId, payoutId: null }, select: { kind: true, amount: true } }),
    payoutDetails(userId, role),
  ]);
  const next = unpaid.reduce((a, e) => a + (MINUS.has(e.kind as LedgerKind) ? -1 : 1) * Number(e.amount), 0);
  const paidYear = payouts.filter((p) => p.status === "paid" && p.periodEnd >= yearStart);
  const paidSum = paidYear.reduce((a, p) => a + Number(p.total), 0);

  // По заказам: сумма заказа, комиссия, удержания, вам
  const orderIds = [...new Set(rows.map((r) => r.orderId).filter((x): x is string => !!x))];
  const orders = await prisma.order.findMany({ where: { id: { in: orderIds } }, select: { id: true, number: true, status: true, orderTotal: true, bath: { select: { title: true } } } });
  const byOrder = new Map<string, { at: Date; commission: number; plus: number; minus: { kind: LedgerKind; amount: number }[] }>();
  const loose: typeof rows = [];
  for (const r of rows) {
    if (!r.orderId) {
      loose.push(r);
      continue;
    }
    const g = byOrder.get(r.orderId) ?? { at: r.createdAt, commission: 0, plus: 0, minus: [] };
    if (r.createdAt > g.at) g.at = r.createdAt;
    if (r.kind === "commission") g.commission += r.amount;
    else if (MINUS.has(r.kind)) g.minus.push({ kind: r.kind, amount: r.amount });
    else g.plus += r.amount;
    byOrder.set(r.orderId, g);
  }
  const table = [
    ...[...byOrder.entries()].map(([id, g]) => {
      const o = orders.find((x) => x.id === id);
      const withheld = g.minus.reduce((a, m) => a + m.amount, 0);
      return {
        key: id,
        at: g.at,
        number: o ? String(o.number) : "—",
        title: o?.bath.title ?? "",
        total: o ? (o.status === "cancelled" || o.status === "breached" ? "отмена" : rub(o.orderTotal)) : "—",
        commission: g.commission ? `−${rub(g.commission)}` : "—",
        held: g.minus.length ? g.minus.map((m) => `−${rub(m.amount)} (${KIND_LABELS[m.kind]})`).join(", ") : g.plus && o && (o.status === "cancelled" || o.status === "breached") ? `+${rub(g.plus)} (${KIND_LABELS.cancel_share})` : "—",
        net: g.plus - g.commission - withheld,
      };
    }),
    ...loose.map((r) => ({ key: r.id, at: r.createdAt, number: "—", title: KIND_LABELS[r.kind], total: "—", commission: "—", held: MINUS.has(r.kind) ? `−${rub(r.amount)} (${KIND_LABELS[r.kind]})` : "—", net: (MINUS.has(r.kind) ? -1 : 1) * r.amount })),
  ].sort((a, b) => b.at.getTime() - a.at.getTime());

  const kpi = { textDecoration: "none" } as const;
  return (
    <>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "12px" }}>
        <h1 className="ch">Выплаты</h1>
        <a className="pbtn line" href={`/api/payouts/act?from=${toDate(from)}&to=${toDate(new Date(to.getTime() - 86_400_000))}`} download>
          Скачать акт сверки
        </a>
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "16px" }} data-testid="payout-summary">
        <div className="kpi" style={{ ...kpi, background: "#fbf3e0", border: "1.5px solid #c9962f" }}>
          <span>БЛИЖАЙШАЯ ВЫПЛАТА</span>
          <strong data-testid="sum-next">{rub(Math.max(0, next))}</strong>
          <small>
            {dayMon(current.end)} · за {dayMon(current.start).split(" ")[0]}–{dayMon(new Date(current.end.getTime() - 1))}
          </small>
        </div>
        <div className="kpi">
          <span>НАЧИСЛЕНО ЗА ПЕРИОД</span>
          <strong data-testid="sum-accrued">{rub(summary.accrued)}</strong>
          <small>
            итого к выплате: <b data-testid="sum-total">{rub(summary.total)}</b>
          </small>
        </div>
        <div className="kpi">
          <span>УДЕРЖАНИЯ</span>
          <strong>
            {summary.withheld ? "−" : ""}
            <span data-testid="sum-withheld">{rub(summary.withheld)}</span>
          </strong>
          <small>{role === "owner" ? "комиссия, штрафы и возвраты" : "комиссия и штрафы за срывы"}</small>
        </div>
        <div className="kpi">
          <span>ВЫПЛАЧЕНО ЗА {new Date(now.getTime() + 3 * 3_600_000).getUTCFullYear()}</span>
          <strong>{rub(paidSum)}</strong>
          <small>
            {paidYear.length} {plural(paidYear.length, "выплата", "выплаты", "выплат")}
          </small>
        </div>
      </div>

      <section className="card" style={{ padding: "12px 20px" }} aria-label="Период">
        <strong style={{ fontSize: "14px" }}>
          Период: {dayMon(from)} — {dayMon(new Date(to.getTime() - 86_400_000))}
          {kind ? ` · ${KIND_LABELS[kind]}` : ""}
        </strong>
        <form method="get" style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-end", gap: "10px", }} aria-label="Фильтры выплат">
          <label className="f">
            С
            <input type="date" name="from" aria-label="С" defaultValue={toDate(from)} />
          </label>
          <label className="f">
            ПО
            <input type="date" name="to" aria-label="По" defaultValue={toDate(new Date(to.getTime() - 86_400_000))} />
          </label>
          <label className="f">
            ВИД
            <select name="kind" aria-label="Вид" defaultValue={kind ?? ""}>
              <option value="">Все</option>
              {Object.entries(KIND_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" className="pbtn dark">
            Показать
          </button>
        </form>
      </section>

      <section className="card" style={{ padding: "8px 16px" }} aria-label="Начисления по заказам">
        <div style={{ overflowX: "auto" }}>
          <table className="t" style={{ minWidth: "760px" }} data-testid="ledger-rows">
            <thead>
              <tr>
                <th>Дата</th>
                <th>Заказ</th>
                <th>{role === "owner" ? "Баня" : "За что"}</th>
                <th style={{ textAlign: "right" }}>Сумма заказа</th>
                <th style={{ textAlign: "right" }}>Комиссия</th>
                <th style={{ textAlign: "right" }}>Удержания</th>
                <th style={{ textAlign: "right" }}>Вам</th>
              </tr>
            </thead>
            <tbody>
              {table.length === 0 && (
                <tr>
                  <td colSpan={7} className="muted">
                    За этот период начислений нет.
                  </td>
                </tr>
              )}
              {table.map((r) => (
                <tr key={r.key}>
                  <td>{dayMon(r.at)}</td>
                  <td>{r.number}</td>
                  <td>{r.title}</td>
                  <td className="n">{r.total}</td>
                  <td className="n">{r.commission}</td>
                  <td className="n">{r.held}</td>
                  <td className="n" style={{ fontWeight: 800 }}>
                    {r.net < 0 ? `−${rub(-r.net)}` : rub(r.net)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(340px, 100%), 1fr))", gap: "16px" }}>
        <section className="card" aria-label="Реквизиты для выплат">
          <h2>Реквизиты для выплат</h2>
          <p style={{ margin: 0, fontSize: "14px" }} data-testid="payout-details">
            {details?.masked ? `${details.masked}${details.inn ? ` · ИНН ${details.inn}` : ""}` : "Реквизиты не указаны — выплаты придут, как только вы их добавите."}
          </p>
          <PayoutDetailsForm role={role} hasDetails={Boolean(details?.masked)} />
        </section>
        <section className="card" aria-label="Как считаем">
          <h2>Как считаем</h2>
          <p style={{ margin: 0, fontSize: "14px", lineHeight: "20px" }}>{lead}</p>
          {payouts.length > 0 && (
            <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: "4px", fontSize: "14px" }} data-testid="payout-history">
              {payouts.slice(0, 6).map((p) => (
                <li key={p.id} style={{ display: "flex", justifyContent: "space-between", gap: "8px" }}>
                  <span>
                    {dayMon(p.periodStart)} — {dayMon(new Date(p.periodEnd.getTime() - 60_000))}
                  </span>
                  <span>
                    <b>{rub(Number(p.total))}</b> · {p.status === "paid" ? `выплачено ${p.paidAt ? dayMon(p.paidAt) : ""}` : "к выплате"}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
