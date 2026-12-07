import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { prisma } from "@gvidon/db";
import { maskPhone } from "@gvidon/shared";
import { CabinetShell } from "@/components/cabinet/CabinetShell";
import { rub } from "@/lib/format";
import { myCertificates } from "@/server/certificates";
import { CLIENT_BOTTOM, clientNav } from "@/server/clientNav";
import { currentSession } from "@/server/session";
import { ClaimForm, GiftedActions } from "./CertActions";

export const metadata: Metadata = { title: "Сертификаты" };
export const dynamic = "force-dynamic";

const MON = ["янв", "фев", "мар", "апр", "мая", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"];
const MON_GEN = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];
const msk = (d: Date) => new Date(d.getTime() + 3 * 3_600_000);
const day = (d: Date) => `${msk(d).getUTCDate()} ${MON[msk(d).getUTCMonth()]}`;

/** Сертификаты клиента по прототипу «7.5 Клиент: сертификаты». */
export default async function CertificatesPage() {
  const s = await currentSession();
  if (!s) redirect("/login?next=/account/certificates");
  const [{ mine, gifted }, nav, me] = await Promise.all([myCertificates(s.userId), clientNav(s.userId), prisma.user.findUnique({ where: { id: s.userId }, select: { phone: true } })]);
  const phone = me?.phone ? maskPhone(me.phone) : "";
  const groups = [...new Set(mine.flatMap((c) => c.txs.map((t) => t.groupId).filter((x): x is string => !!x)))];
  const orderNums = new Map(
    (await prisma.order.findMany({ where: { groupId: { in: groups } }, select: { groupId: true, number: true, bath: { select: { title: true } } }, orderBy: { number: "asc" } })).reduce<[string, string][]>((acc, o) => {
      const prev = acc.find(([g]) => g === o.groupId);
      if (prev) prev[1] += `, ${o.bath.title}`;
      else acc.push([o.groupId as string, `заказ ${o.number}, ${o.bath.title}`]);
      return acc;
    }, []),
  );

  return (
    <CabinetShell who={nav.who} nav={nav.nav} active="/account/certificates" bottom={CLIENT_BOTTOM} label="Кабинет клиента">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
        <h1 className="ch">Сертификаты</h1>
        <a className="pbtn" href="/sertifikaty">
          Подарить сертификат
        </a>
      </div>

      {mine.length === 0 && (
        <section className="card" data-testid="no-certs">
          <strong>Пока сертификатов нет</strong>
          <span className="muted" style={{ fontSize: "14px" }}>
            Если вам подарили сертификат на этот номер ({phone}), он появится здесь сам. Есть код с открытки — введите его ниже.
          </span>
        </section>
      )}
      {mine.map((c) => {
        const spentPct = c.amount ? Math.round((c.balance / c.amount) * 100) : 0;
        const exp = msk(c.expiresAt);
        const usable = c.status === "active" && c.balance > 0;
        return (
          <section key={c.id} className="card" style={{ background: "#15263b", color: "#f3e9d8", flexDirection: "row", flexWrap: "wrap", gap: "24px", alignItems: "center", padding: "24px" }} data-testid="my-cert">
            <div style={{ width: "300px", maxWidth: "100%", height: "180px", flex: "none", borderRadius: "16px", background: "linear-gradient(135deg,#1e3352,#15263b)", border: "2px solid #c9962f", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "16px 18px", boxSizing: "border-box" }}>
              <span style={{ fontFamily: "var(--font-monomakh), serif", fontSize: "22px", color: "#f3e9d8" }}>Царь Гвидон</span>
              <span style={{ fontFamily: "var(--font-monomakh), serif", fontSize: "28px", color: "#d9a532" }}>Баня в подарок</span>
              <span style={{ font: "700 13px var(--font-manrope)", color: "#e8dcc6", letterSpacing: ".1em" }}>
                {c.code} · {rub(c.amount)}
              </span>
            </div>
            <div style={{ flex: "1 1 260px", display: "flex", flexDirection: "column", gap: "6px" }}>
              <span className="tag" style={{ color: "#d9a532" }}>
                ПОДАРОК ОТ {c.fromName.toUpperCase()} · {day(c.createdAt).toUpperCase()} {msk(c.createdAt).getUTCFullYear()}
              </span>
              <strong style={{ fontSize: "22px" }}>
                Остаток {rub(c.balance)} <span style={{ fontSize: "15px", color: "#c9b9a3", fontWeight: 600 }}>из {rub(c.amount)}</span>
              </strong>
              <div style={{ height: "8px", borderRadius: "4px", background: "#2b4468", maxWidth: "360px" }}>
                <div style={{ width: `${spentPct}%`, height: "8px", borderRadius: "4px", background: "#d9a532" }} />
              </div>
              {c.message && <span style={{ fontSize: "14px", color: "#e8dcc6" }}>«{c.message}»</span>}
              <span style={{ fontSize: "14px", color: "#e8dcc6" }}>
                {c.status === "expired" ? "Срок действия истёк" : `Действует до ${exp.getUTCDate()} ${MON_GEN[exp.getUTCMonth()]} ${exp.getUTCFullYear()}`} · привязан к вашему номеру {phone}
              </span>
            </div>
            {usable && (
              <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                <a className="pbtn" href="/search">
                  Выбрать баню
                </a>
                <span style={{ fontSize: "12px", color: "#c9b9a3", maxWidth: "200px" }}>Спишем сколько нужно, остаток сохранится. Не хватит — доплатите картой.</span>
              </div>
            )}
          </section>
        );
      })}

      <div className="grid2" style={{ alignItems: "start" }}>
        <div className="card">
          <h2>Подаренные мной</h2>
          {gifted.length === 0 ? (
            <span className="muted" style={{ fontSize: "14px" }}>
              Вы ещё не дарили сертификаты. <a href="/sertifikaty">Подарить баню</a>
            </span>
          ) : (
            <table className="t" data-testid="gifted">
              <thead>
                <tr>
                  <th>Кому</th>
                  <th>Код</th>
                  <th>Статус</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {gifted.map((g) => {
                  const pill =
                    g.status === "scheduled"
                      ? { cls: "pill navy", t: `придёт ${day(g.sendAt)} в ${String(msk(g.sendAt).getUTCHours()).padStart(2, "0")}:${String(msk(g.sendAt).getUTCMinutes()).padStart(2, "0")}` }
                      : g.status === "sent"
                        ? { cls: "pill wait", t: "ждёт получателя · SMS отправлено" }
                        : g.status === "active"
                          ? { cls: "pill ok", t: `получен · потрачено ${rub(g.amount - g.balance)} из ${rub(g.amount)}` }
                          : g.status === "refunded"
                            ? { cls: "pill bad", t: "деньги возвращены" }
                            : { cls: "pill", t: "срок истёк" };
                  return (
                    <tr key={g.id} data-testid="gifted-row">
                      <td>
                        {g.recipientName} · {g.recipientPhoneMasked}
                      </td>
                      <td>
                        {g.code} · {rub(g.amount)}
                      </td>
                      <td>
                        <span className={pill.cls}>{pill.t}</span>
                      </td>
                      <td>{(g.status === "scheduled" || g.status === "sent") && <GiftedActions id={g.id} />}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          <span className="muted" style={{ fontSize: "12px" }}>
            Пока получатель не активировал сертификат, можно поменять номер или вернуть деньги.
          </span>
        </div>
        <div className="card">
          <h2>Есть код с открытки?</h2>
          <span style={{ fontSize: "14px", lineHeight: "20px" }}>Если сертификат подарили на другой номер или вы потеряли SMS — введите код. Мы пришлём SMS-подтверждение на номер, к которому привязан сертификат.</span>
          <ClaimForm />
          {mine.some((c) => c.txs.length > 0) && (
            <>
              <span className="tag" style={{ marginTop: "6px" }}>
                ИСТОРИЯ
              </span>
              {mine.flatMap((c) =>
                c.txs.map((t) => (
                  <div key={t.id} style={{ display: "flex", justifyContent: "space-between", fontSize: "13px", padding: "6px 0", borderBottom: "1px solid #e2e5ea", gap: "8px" }}>
                    <span>
                      {day(t.createdAt)} · {t.kind === "issue" ? `получен от ${c.fromName}` : t.kind === "spend" ? (orderNums.get(t.groupId ?? "") ?? "оплата заказа") : "возврат на сертификат"}
                    </span>
                    <strong style={{ color: t.amount < 0 ? "#b23a3a" : undefined }}>
                      {t.amount > 0 ? "+" : "−"}
                      {rub(Math.abs(t.amount))}
                    </strong>
                  </div>
                )),
              )}
            </>
          )}
        </div>
      </div>
    </CabinetShell>
  );
}
