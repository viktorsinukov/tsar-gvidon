import type { Metadata } from "next";
import { prisma } from "@gvidon/db";
import { requireOwner } from "@/server/owner";
import { reviewAuthor } from "@/server/reviews";
import { dayMon } from "@/lib/format";
import { GiftToggle } from "./GiftToggle";
import { ReplyForm } from "./ReplyForm";

export const metadata: Metadata = { title: "Отзывы" };

function plural(n: number, one: string, few: string, many: string) {
  const m10 = n % 10;
  const m100 = n % 100;
  return m10 === 1 && m100 !== 11 ? one : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? few : many;
}
const stars = (n: number) => "★".repeat(n) + "☆".repeat(5 - n);

/** Прототип «5.6 Отзывы»: общий рейтинг, распределение оценок, подарок за отзыв, ответы владельца. */
export default async function OwnerReviews({ searchParams }: { searchParams: Promise<{ bath?: string; f?: string }> }) {
  const owner = await requireOwner();
  if (!owner) return null;
  const sp = await searchParams;
  const ownerId = owner.session.userId;
  const baths = await prisma.bath.findMany({ where: { ownerId }, orderBy: { createdAt: "asc" }, select: { id: true, title: true, reviewGift: true } });
  const bath = baths.find((b) => b.id === sp.bath) ?? null;
  const all = await prisma.review.findMany({
    where: { bath: { ownerId }, ...(bath ? { bathId: bath.id } : {}) },
    orderBy: { createdAt: "desc" },
    take: 300,
    select: { id: true, rating: true, text: true, reply: true, status: true, createdAt: true, order: { select: { number: true } }, clientId: true, bath: { select: { title: true } } },
  });
  const names = new Map((await prisma.user.findMany({ where: { id: { in: [...new Set(all.map((r) => r.clientId))] } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
  const published = all.filter((r) => r.status === "published");
  const avg = published.length ? published.reduce((a, r) => a + r.rating, 0) / published.length : null;
  const reviews = sp.f === "noreply" ? all.filter((r) => !r.reply) : all;
  const dist = [5, 4, 3, 2, 1].map((s) => ({ s, n: published.filter((r) => r.rating === s).length })).filter((d) => d.n > 0 || d.s >= 3);
  const max = Math.max(1, ...dist.map((d) => d.n));
  const gifts = [...new Set((bath ? [bath] : baths).map((b) => b.reviewGift ?? ""))];
  const gift = gifts.length === 1 ? gifts[0] || null : (gifts.find(Boolean) ?? null);
  const q = (patch: { bath?: string | null; f?: string | null }) => {
    const p = new URLSearchParams();
    const b = patch.bath === undefined ? bath?.id : patch.bath;
    const f = patch.f === undefined ? sp.f : patch.f;
    if (b) p.set("bath", b);
    if (f) p.set("f", f);
    const s = p.toString();
    return `/owner/reviews${s ? `?${s}` : ""}`;
  };
  const allAvg = avg ? avg.toLocaleString("ru-RU", { maximumFractionDigits: 1, minimumFractionDigits: 1 }) : "—";
  const chipOn = { display: "inline-flex", alignItems: "center", gap: "8px", minHeight: "44px", padding: "0 14px", borderRadius: "12px", background: "#15263b", color: "#ffffff", font: "800 14px var(--font-manrope)", textDecoration: "none" } as const;
  const chipOff = { ...chipOn, background: "#ffffff", color: "#15263b", border: "1.5px solid #e6e0d6" } as const;

  return (
    <>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "12px" }}>
        <h1 className="ch">Отзывы</h1>
        <span style={{ fontSize: "14px", color: "#5a4a3c" }}>{bath ? `Рейтинг бани «${bath.title}»` : "Общий рейтинг по всем вашим баням"}</span>
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: "8px" }}>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
          <a href={q({ bath: null })} style={bath ? chipOff : chipOn}>
            Все бани
          </a>
          <details style={{ position: "relative" }}>
            <summary style={{ ...(bath ? chipOn : chipOff), listStyle: "none", cursor: "pointer", minWidth: "240px", justifyContent: "space-between" }}>{bath ? bath.title : "Выбрать баню"} ▾</summary>
            <div style={{ position: "absolute", zIndex: 5, top: "46px", left: 0, minWidth: "min(260px, calc(100vw - 32px))", padding: "6px", borderRadius: "12px", background: "#ffffff", border: "1px solid #e6e0d6", boxShadow: "0 8px 24px rgba(21,38,59,.14)", display: "flex", flexDirection: "column" }}>
              {baths.map((b) => (
                <a key={b.id} href={q({ bath: b.id })} style={{ padding: "8px 10px", borderRadius: "8px", textDecoration: "none", fontWeight: 700, fontSize: "14px" }}>
                  {b.title}
                </a>
              ))}
            </div>
          </details>
        </div>
        <div style={{ display: "flex", gap: "8px" }}>
          <a href={q({ f: null })} style={sp.f === "noreply" ? chipOff : chipOn}>
            Все отзывы
          </a>
          <a href={q({ f: "noreply" })} style={sp.f === "noreply" ? chipOn : chipOff}>
            Без ответа
          </a>
        </div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(320px, 100%), 1fr))", gap: "16px", alignItems: "start" }}>
        <section className="card" aria-label="Рейтинг и подарок за отзыв" style={{ maxWidth: "420px" }}>
          <strong style={{ fontSize: "48px", fontWeight: 800 }} data-testid="reviews-avg">
            ★ {allAvg}
          </strong>
          <span style={{ fontSize: "16px", color: "#5a4a3c" }}>
            {published.length} {plural(published.length, "отзыв", "отзыва", "отзывов")}
            {bath ? "" : ` по ${baths.length} ${plural(baths.length, "бане", "баням", "баням")}`}
          </span>
          {dist.map((d) => (
            <div key={d.s} style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "14px" }}>
              <span style={{ minWidth: "28px" }}>{d.s} ★</span>
              <span style={{ flex: 1, height: "6px", borderRadius: "8px", background: "#e6e0d6" }}>
                <span style={{ display: "block", width: `${Math.round((d.n / max) * 100)}%`, height: "100%", borderRadius: "8px", background: "#c9962f" }} />
              </span>
              <span style={{ minWidth: "24px", textAlign: "right" }}>{d.n}</span>
            </div>
          ))}
          <div style={{ display: "flex", justifyContent: "space-between", paddingTop: "10px", borderTop: "1px solid #e6e0d6" }}>
            <span className="tag">ПОДАРОК ЗА ОТЗЫВ</span>
            <span style={{ font: "800 11px var(--font-manrope)", color: "#3e6a4a" }}>БЕСПЛАТНО</span>
          </div>
          <GiftToggle bathId={bath?.id ?? null} gift={gift} />
          <span style={{ fontSize: "12px", color: "#5a4a3c" }}>Отзыв может оставить только клиент с завершённым заказом — один отзыв на заказ.</span>
        </section>
        <section className="card" aria-label="Отзывы клиентов" style={{ gap: 0 }}>
          {reviews.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>
              {sp.f === "noreply" ? "На все отзывы вы уже ответили." : "Пока нет отзывов — они появятся после первых завершённых заказов."}
            </p>
          ) : (
            <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column" }} data-testid="owner-reviews">
              {reviews.map((r) => (
                <li key={r.id} style={{ display: "flex", flexDirection: "column", gap: "6px", padding: "16px 0", borderBottom: "1px solid #e6e0d6" }}>
                  <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px", fontSize: "14px" }}>
                    <span className="pill" style={{ background: "#f9eeda", color: "#7b3f22" }}>
                      {r.bath.title}
                    </span>
                    <span className="muted">
                      {reviewAuthor(names.get(r.clientId))} · {dayMon(r.createdAt)} · заказ {r.order.number}
                    </span>
                    <span style={{ color: "#c9962f", letterSpacing: "2px" }} aria-label={`Оценка ${r.rating} из 5`}>
                      {stars(r.rating)}
                    </span>
                    {r.status === "hidden" && <span className="pill">скрыт модератором</span>}
                  </div>
                  {r.text && <p style={{ margin: 0, fontSize: "16px" }}>{r.text}</p>}
                  {r.reply ? (
                    <div style={{ padding: "10px 14px", borderRadius: "12px", background: "#ffffff", borderLeft: "3px solid #c9962f" }}>
                      <span className="tag">ВАШ ОТВЕТ</span>
                      <p style={{ margin: "2px 0 0", fontSize: "14px" }}>{r.reply}</p>
                    </div>
                  ) : (
                    <ReplyForm reviewId={r.id} />
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
