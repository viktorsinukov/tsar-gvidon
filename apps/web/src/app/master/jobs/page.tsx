import type { Metadata } from "next";
import { prisma } from "@gvidon/db";
import { batherNet, periodOf } from "@gvidon/shared";
import { batherRating, jobsFor, requireBather } from "@/server/bathers";
import { statement } from "@/server/ledger";
import { dayMon, hm, rub } from "@/lib/format";
import { ReviewReply } from "./ReviewReply";

export const metadata: Metadata = { title: "Выезды, выплаты, отзывы" };

const DAY = 86_400_000;

/** Прототип «10.2 Выезды, выплаты, отзывы»: ближайшая выплата, рейтинг, выезды с анкетой, начисления, отзывы. */
export default async function MasterJobs() {
  const b = await requireBather();
  if (!b) return null;
  const uid = b.session.userId;
  const now = new Date();
  const period = periodOf(now);
  const [jobs, rating, unpaid, offers30, reviews, money] = await Promise.all([
    jobsFor(uid),
    batherRating([uid]),
    prisma.ledgerEntry.findMany({ where: { recipientId: uid, payoutId: null }, select: { kind: true, amount: true } }),
    prisma.batherOffer.groupBy({ by: ["status"], where: { batherId: uid, createdAt: { gt: new Date(now.getTime() - 30 * DAY) } }, _count: true }),
    prisma.batherReview.findMany({ where: { batherId: uid }, orderBy: { createdAt: "desc" }, take: 30 }),
    statement(uid, new Date(period.start.getTime() - 28 * DAY), new Date(now.getTime() + DAY)),
  ]);
  const clients = await prisma.user.findMany({ where: { id: { in: reviews.map((r) => r.clientId) } }, select: { id: true, name: true } });
  const next = unpaid.reduce((a, e) => a + (["commission", "penalty"].includes(e.kind) ? -1 : 1) * Number(e.amount), 0);
  const r = rating.get(uid);
  const total30 = offers30.reduce((a, g) => a + g._count, 0);
  const won30 = offers30.find((g) => g.status === "accepted")?._count ?? 0;
  const upcoming = jobs.filter((j) => j.request.status === "accepted").sort((a, c) => a.request.at.getTime() - c.request.at.getTime());
  return (
    <>
      <h1 className="ch">Выезды, выплаты, отзывы</h1>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "16px" }} data-testid="master-kpi">
        <div className="kpi" style={{ background: "#fbf3e0", border: "1.5px solid #c9962f" }}>
          <span>БЛИЖАЙШАЯ ВЫПЛАТА</span>
          <strong data-testid="master-next-payout">{rub(Math.max(0, next))}</strong>
          <small>{dayMon(period.end)}</small>
        </div>
        <div className="kpi">
          <span>РЕЙТИНГ</span>
          <strong>{r ? `★ ${r.avg.toLocaleString("ru-RU")}` : "—"}</strong>
          <small>{r ? `${r.count} отзывов` : "пока без отзывов"}</small>
        </div>
        <div className="kpi">
          <span>ПРЕДЛОЖЕНИЙ ПРИНЯТО</span>
          <strong>{total30 ? Math.round((won30 / total30) * 100) : 0} %</strong>
          <small>за 30 дней</small>
        </div>
        <div className="kpi">
          <span>СРЫВОВ</span>
          <strong>{b.profile.noShowCount}</strong>
          <small>из 2 допустимых</small>
        </div>
      </div>
      <section className="card" style={{ padding: "12px 16px" }} aria-label="Ближайшие выезды">
        <h2>Ближайшие выезды</h2>
        {upcoming.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>
            Пока нет — отправляйте предложения в «Заявках».
          </p>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table className="t" style={{ minWidth: "720px" }} data-testid="master-jobs">
              <thead>
                <tr>
                  <th>Когда</th>
                  <th>Где</th>
                  <th>Заказ</th>
                  <th>Гости</th>
                  <th style={{ textAlign: "right" }}>Вам</th>
                </tr>
              </thead>
              <tbody>
                {upcoming.map((j) => {
                  const open = j.request.at.getTime() - now.getTime() <= 3 * 3_600_000;
                  return (
                    <tr key={j.id}>
                      <td>
                        {dayMon(j.request.at)}, {hm(j.request.at)}
                      </td>
                      <td>
                        {j.order?.addressText ?? j.request.place}
                        <br />
                        <span className="muted" style={{ fontSize: "12px" }}>
                          {open ? "телефон клиента открыт" : `телефон клиента откроется в ${hm(new Date(j.request.at.getTime() - 3 * 3_600_000))}`}
                        </span>
                      </td>
                      <td>
                        {j.request.hours} ч · заказ {j.order?.number}
                      </td>
                      <td>
                        {j.request.adults + j.request.kids} · {j.health.length ? "анкета ✓" : "анкеты нет"}
                      </td>
                      <td className="n" style={{ fontWeight: 800 }}>
                        {rub(batherNet(j.price))}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {upcoming.some((j) => j.health.length) && (
          <details>
            <summary style={{ cursor: "pointer", fontWeight: 800, fontSize: "14px" }}>Анкеты здоровья гостей</summary>
            {upcoming
              .filter((j) => j.health.length)
              .map((j) => (
                <p key={j.id} style={{ fontSize: "13px" }} data-testid="job-health">
                  Заказ {j.order?.number}: {j.health.map((g) => `${g.name} (${g.age || "—"}): сердце — ${g.heart}, аллергия — ${g.allergy}, опыт — ${g.experience}`).join("; ")}
                </p>
              ))}
          </details>
        )}
      </section>
      <section className="card" aria-label="Выплаты">
        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
          <h2>Выплаты</h2>
          <a className="pbtn line" href="/api/payouts/act" download>
            Скачать акт-сверку
          </a>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "16px" }}>
          <div className="kpi" style={{ background: "#ffffff" }}>
            <span>НАЧИСЛЕНО</span>
            <strong>{rub(money.summary.accrued)}</strong>
            <small>за последние 6 недель</small>
          </div>
          <div className="kpi" style={{ background: "#ffffff" }}>
            <span>УДЕРЖАНО</span>
            <strong>{rub(money.summary.withheld)}</strong>
            <small>комиссия 10 % и поздние отмены</small>
          </div>
          <div className="kpi" style={{ background: "#ffffff" }}>
            <span>ИТОГО ЗА ПЕРИОД</span>
            <strong data-testid="master-total">{rub(money.summary.total)}</strong>
            <small>после комиссии 10 %</small>
          </div>
        </div>
        <span className="muted" style={{ fontSize: "12px" }}>
          Раз в 14 дней на карту · суммы уже за вычетом 10 % · чек самозанятого формируется сам · рефералы — ваш заработок, выводятся вместе с парениями.
        </span>
      </section>
      <section className="card" aria-label="Отзывы">
        <h2>Отзывы{r ? ` · ★ ${r.avg.toLocaleString("ru-RU")}` : ""}</h2>
        {reviews.length === 0 && (
          <p className="muted" style={{ margin: 0 }}>
            Отзывы появятся после первых парений.
          </p>
        )}
        {reviews.map((rv) => (
          <div key={rv.id} style={{ display: "flex", flexDirection: "column", gap: "4px", padding: "10px 0", borderBottom: "1px solid #e2e5ea" }} data-testid="master-review">
            <span style={{ fontSize: "13px" }}>
              <b>{(clients.find((c) => c.id === rv.clientId)?.name ?? "Гость").split(/\s+/)[0]}</b> · {dayMon(rv.createdAt)} · <span style={{ color: "#c9962f" }}>{"★".repeat(rv.rating)}</span>
            </span>
            {rv.text && <span style={{ fontSize: "14px" }}>{rv.text}</span>}
            {rv.reply ? <span style={{ fontSize: "13px", color: "#5a4a3c" }}>Ваш ответ: {rv.reply}</span> : <ReviewReply id={rv.id} />}
          </div>
        ))}
      </section>
    </>
  );
}
