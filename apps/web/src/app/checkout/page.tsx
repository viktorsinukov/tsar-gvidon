/* eslint-disable @next/next/no-img-element -- фото бань отдаёт наш API с ресайзом (?w=) */
import type { Metadata } from "next";
import { RememberCart } from "@/components/brand/CartButton";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { BATH_TYPES, DEFAULT_SETTINGS, QUOTE_FAILURE_TEXT, cancellationSchedule } from "@gvidon/shared";
import { prisma } from "@gvidon/db";
import { cartParams, parseCart } from "@/lib/cart";
import { rub } from "@/lib/format";
import { mskToDate, parseQuery, toParams } from "@/lib/search";
import { track } from "@/server/metrics";
import { priceCart, priceOrder } from "@/server/orders";
import { spendable } from "@/server/certificates";
import { bonusBalance } from "@/server/referral";
import { ratingOf } from "@/server/reviews";
import { currentSession } from "@/server/session";
import { LoginForm } from "../login/LoginForm";
import { PayStep, StepOneNext } from "./steps";
import { marketingOffer } from "@/server/marketing";

export const metadata: Metadata = { title: "Оформление брони" };
export const dynamic = "force-dynamic";

type Raw = Record<string, string | string[] | undefined>;
const MON = ["янв", "фев", "мар", "апр", "мая", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"];
const msk = (d: Date) => new Date(d.getTime() + 3 * 3_600_000);
const short = (d: Date) => {
  const m = msk(d);
  return `${m.getUTCDate()} ${MON[m.getUTCMonth()]}, ${String(m.getUTCHours()).padStart(2, "0")}:${String(m.getUTCMinutes()).padStart(2, "0")}`;
};
function plural(n: number, one: string, few: string, many: string) {
  const m10 = n % 10;
  const m100 = n % 100;
  return m10 === 1 && m100 !== 11 ? one : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? few : many;
}

const STEP_LABELS = ["Заказ", "Вход по SMS", "Оплата", "Бронь отправлена"];

/** Оформление брони по прототипу «4к. Оформление брони — компьютер»: заказ → вход по SMS → оплата → бронь отправлена. */
export default async function CheckoutPage({ searchParams }: { searchParams: Promise<Raw> }) {
  const raw = await searchParams;
  const q = parseQuery(raw);
  const cart = parseCart(raw);
  const deliveryAt = mskToDate(q.from);
  const pickupAt = mskToDate(q.to);
  if (!cart.bathId || !deliveryAt || !pickupAt) notFound();
  const address = !q.self && q.lat !== null && q.lng !== null ? { text: q.addr || "Адрес клиента", lat: q.lat, lng: q.lng } : null;
  const session = await currentSession();
  const wanted = Number(Array.isArray(raw.step) ? raw.step[0] : raw.step) || 1;
  const step = wanted >= 3 && !session ? 2 : wanted === 2 && session ? 3 : Math.min(3, Math.max(1, wanted));

  const input = { bathId: cart.bathId, deliveryAt, pickupAt, selfPickup: q.self, address, extras: cart.extras, brand: cart.brand, comment: cart.comment, also: cart.also, bather: cart.bather, corp: cart.corp ?? false };
  const priced = await priceCart(input, session?.userId);
  const base = await priceOrder({ ...input, extras: [], brand: [] });
  if ("error" in base) notFound();
  await track("checkout_view");

  const self = (patch: Partial<typeof cart>, s?: number) => `/checkout?${cartParams({ ...cart, ...patch })}&${toParams(q)}${s ? `&step=${s}` : ""}`;
  const bathHref = `/baths/${cart.bathId}?${toParams(q)}`;
  const bath = base.bath;
  const [ratings, owner] = await Promise.all([ratingOf([bath.id]), prisma.user.findUnique({ where: { id: bath.ownerId }, select: { name: true } })]);
  const rating = ratings.get(bath.id);

  const header = (
    <p style={{ maxWidth: "1240px", margin: "0 auto", padding: "12px 24px 0", fontSize: "14px", color: "#5a4a3c" }}>🔒 Защищённая оплата · поддержка 9:00–23:00</p>
  );

  if ("error" in priced) {
    return (
      <main className="p-BookingDesktop" style={{ fontFamily: "var(--font-manrope), sans-serif", color: "#15263b", background: "#ffffff" }}>
        {header}
        <div style={{ maxWidth: "1240px", margin: "0 auto", padding: "28px 24px 48px", display: "flex", flexDirection: "column", gap: "16px" }}>
          <a href={bathHref} style={{ fontSize: "14px", fontWeight: 700, textDecoration: "none" }}>
            ← Вернуться к бане
          </a>
          <p role="alert" style={{ padding: "14px 18px", borderRadius: "12px", background: "#fbebeb", color: "#8a2c2c", fontWeight: 700 }}>
            {QUOTE_FAILURE_TEXT[priced.error as keyof typeof QUOTE_FAILURE_TEXT] ?? (priced.error === "dates_taken" ? "Эти даты уже заняты — выберите другие." : priced.error === "brand_taken" ? "Фирменную вещь на эти даты уже забрал другой клиент — вернитесь к бане и уберите её." : "Эту корзину нельзя оформить — вернитесь к бане и проверьте даты и адрес.")}
          </p>
        </div>
      </main>
    );
  }

  const { main, also, gift } = priced;
  const all = [main, ...also];
  const total = all.reduce((s, p) => s + p.quote.orderTotal, 0);
  const deposit = all.reduce((s, p) => s + p.quote.deposit, 0);
  const days = main.quote.rental.units;
  const daily = main.quote.rental.mode === "daily";
  const rentLabel = (p: typeof main) => (p.quote.rental.mode === "daily" ? `${p.quote.rental.units} ${plural(p.quote.rental.units, "день", "дня", "дней")}${p.quote.rental.unitPrice ? ` × ${rub(p.quote.rental.unitPrice)}` : ""}` : `${p.quote.rental.units} ч`);
  const km = main.quote.delivery?.km ?? null;
  const sched = cancellationSchedule(deliveryAt, total);
  const c = DEFAULT_SETTINGS.cancellation;
  const bonus = session ? await bonusBalance(session.userId) : 0;
  const marketing = session ? await marketingOffer(session.userId) : { consented: true, bonus: 0 };
  const certs = session ? await spendable(session.userId) : [];
  const site = bath.checklist.main?.site_size;
  const access = bath.checklist.main?.access;

  const lines: { kind: string; name: string; note: string; price: string; remove: string }[] = [
    ...also.map((p) => ({
      kind: (BATH_TYPES[p.bath.type as keyof typeof BATH_TYPES] ?? "Баня").toUpperCase(),
      name: p.bath.title,
      note: `${rentLabel(p)} + доставка ${rub(p.quote.deliveryTotal)} · залог ${rub(p.quote.deposit)}`,
      price: rub(p.quote.orderTotal),
      remove: self({ also: cart.also.filter((x) => x !== p.bath.id) }),
    })),
    ...main.chosen.map((e) => ({ kind: "ДОП", name: `${e.title} × ${e.qty}`, note: e.note ?? "", price: rub(e.price * e.qty), remove: self({ extras: cart.extras.filter((x) => x.id !== e.id) }) })),
    ...main.brand.map((b) => ({ kind: "★ ФИРМЕННОЕ", name: `${b.title.replace(/^★ /, "")} × ${b.qty}`, note: "фирменный инвентарь «Царь Гвидон»", price: rub(b.price * b.qty), remove: self({ brand: cart.brand.filter((x) => x.code !== b.code) }) })),
    ...(gift ? [{ kind: "🎁 ПОДАРОК", name: gift.title, note: "за ваш отзыв у этого владельца", price: gift.amount ? `−${rub(gift.amount)}` : "0 ₽", remove: "" }] : []),
    ...(cart.bather
      ? [{ kind: "БАНЩИК", name: "Заявка на банщика", note: `${cart.bather.hours} ч · ${cart.bather.adults} ${plural(cart.bather.adults, "взрослый", "взрослых", "взрослых")}${cart.bather.kids ? ` · ${cart.bather.kids} дет.` : ""} · цену пришлёт мастер, утвердите в кабинете`, price: "после согласования", remove: self({ bather: null }) }]
      : []),
  ];

  const stepNav = (
    <nav aria-label="Шаги оформления" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: "8px" }}>
      {STEP_LABELS.map((label, k) => {
        const n = k + 1;
        const done = n < step;
        const cur = n === step;
        const inner: ReactNode = (
          <>
            <span style={{ flex: "none", width: "28px", height: "28px", borderRadius: "50%", background: done || cur ? "#15263b" : "#ffffff", color: done || cur ? "#ffffff" : "#5a4a3c", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 800 }}>{done ? "✓" : n}</span>
            {label}
          </>
        );
        const st = { display: "flex", alignItems: "center", gap: "10px", padding: "12px 14px", borderRadius: "12px", borderBottom: `4px solid ${cur || done ? "#c9962f" : "#e6e0d6"}`, background: cur ? "#fbf3e0" : "#f6f3ee", font: "700 14px var(--font-manrope)", color: "#15263b", textDecoration: "none" } as const;
        return done && n === 1 ? (
          <a key={label} href={self({}, 1)} style={st} aria-current={cur ? "step" : undefined}>
            {inner}
          </a>
        ) : (
          <span key={label} style={st} aria-current={cur ? "step" : undefined}>
            {inner}
          </span>
        );
      })}
    </nav>
  );

  const payload = {
    bathId: cart.bathId,
    deliveryAt: deliveryAt.toISOString(),
    pickupAt: pickupAt.toISOString(),
    selfPickup: q.self,
    address,
    extras: cart.extras,
    brand: cart.brand,
    also: cart.also,
    corp: cart.corp ?? false,
    bather: cart.bather,
    comment: cart.comment,
  };

  return (
    <main className="p-BookingDesktop" style={{ fontFamily: "var(--font-manrope), sans-serif", color: "#15263b", background: "#ffffff" }}>
      {header}
      <RememberCart count={all.length} />
      {cart.corp && (
        <p data-testid="corp-checkout" style={{ maxWidth: "1240px", margin: "12px auto 0", padding: "12px 16px", borderRadius: "12px", background: "#fbf3e0", border: "1.5px solid #c9962f", fontSize: "14px", lineHeight: "21px", boxSizing: "border-box" }}>
          <b>Корпоративный заказ: {all.length} {plural(all.length, "баня", "бани", "бань")} и чанов в одном оформлении.</b> Оплата одна, а каждый владелец получит свою заявку и подтвердит её отдельно. Если кто-то откажет — вернём деньги за его баню и предложим замену.
        </p>
      )}
      <div style={{ maxWidth: "1240px", margin: "0 auto", padding: "28px 24px 48px", display: "flex", flexDirection: "column", gap: "24px" }}>
        <a href={bathHref} style={{ fontSize: "14px", fontWeight: 700, color: "#15263b", textDecoration: "none" }}>
          ← Вернуться к бане
        </a>
        {stepNav}
        <p style={{ margin: 0, padding: "10px 14px", borderRadius: "12px", background: "#efdcae", fontSize: "14px", fontWeight: 600 }} data-testid="test-mode">
          Тестовый режим оплаты: деньги не списываются, всё остальное — как при настоящей брони.
        </p>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "32px", alignItems: "flex-start" }}>
          <div style={{ flex: "999 1 560px", minWidth: 0, display: "flex", flexDirection: "column", gap: "20px" }}>
            {step === 1 && (
              <>
                <h1 style={{ margin: 0, fontSize: "32px", fontWeight: 800 }}>Проверьте заказ</h1>
                <section className="card">
                  <div style={{ display: "flex", gap: "16px", flexWrap: "wrap" }}>
                    {bath.photos[0] ? (
                      <img src={`/api/media/${bath.photos[0]}?w=400`} alt={bath.title} style={{ width: "180px", height: "120px", borderRadius: "12px", objectFit: "cover", flex: "none" }} />
                    ) : (
                      <div className="ph" style={{ width: "180px", height: "120px", borderRadius: "12px", flex: "none" }}>
                        ФОТО БАНИ
                      </div>
                    )}
                    <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: "6px", minWidth: "200px" }}>
                      <span className="tag">{(BATH_TYPES[bath.type as keyof typeof BATH_TYPES] ?? "Баня").toUpperCase()}</span>
                      <strong style={{ fontSize: "20px" }}>{bath.title}</strong>
                      <span style={{ fontSize: "14px", color: "#5a4a3c" }}>
                        {[rating ? `★ ${rating.avg.toFixed(1).replace(".", ",")} · ${rating.count} ${plural(rating.count, "отзыв", "отзыва", "отзывов")}` : null, bath.year ? `${bath.year} г.` : null, bath.steamCount ? `${bath.steamCount} парений через нас` : null].filter(Boolean).join(" · ")}
                      </span>
                      <span style={{ fontSize: "14px", color: "#5a4a3c" }}>Владелец: {owner?.name ? `«${owner.name}»` : "проверенный партнёр"} · подтверждает за {DEFAULT_SETTINGS.timers.ownerConfirmMinutes} минут</span>
                    </div>
                    <a href={bathHref} style={{ fontSize: "14px", fontWeight: 700, alignSelf: "flex-start" }}>
                      Изменить
                    </a>
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: "10px" }}>
                    <div className="lbl">
                      ПРИВЕЗТИ<span className="inp" style={{ display: "flex", alignItems: "center", letterSpacing: "normal" }}>{short(deliveryAt)}</span>
                    </div>
                    <div className="lbl">
                      ЗАБРАТЬ<span className="inp" style={{ display: "flex", alignItems: "center", letterSpacing: "normal" }}>{short(pickupAt)}</span>
                    </div>
                    <div className="lbl">
                      АДРЕС<span className="inp" style={{ display: "flex", alignItems: "center", letterSpacing: "normal", overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis" }}>{q.self ? "самовывоз" : q.addr || "ваш адрес"}</span>
                    </div>
                  </div>
                  <span style={{ fontSize: "14px", color: "#5a4a3c" }}>
                    {[km !== null ? `${km} км от базы владельца` : q.self ? "заберёте со стоянки владельца" : null, site ? `нужна ровная площадка ${site}` : null, access ? `подъезд: ${access}` : null].filter(Boolean).join(" · ")}
                  </span>
                </section>
                <section className="card">
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                    <h2 className="h2">Что ещё в заказе</h2>
                    <a href={bathHref} style={{ fontSize: "14px", fontWeight: 700 }}>
                      Добавить ещё
                    </a>
                  </div>
                  {lines.length === 0 ? (
                    <span style={{ fontSize: "14px", color: "#5a4a3c" }}>Только баня. Допы, чан или банщика можно добавить на карточке бани.</span>
                  ) : (
                    <div style={{ display: "flex", flexDirection: "column" }} data-testid="checkout-lines">
                      {lines.map((l) => (
                        <div key={l.name} style={{ display: "flex", alignItems: "center", gap: "12px", padding: "10px 0", borderBottom: "1px solid #e6e0d6", flexWrap: "wrap" }}>
                          <span style={{ flex: "none", minWidth: "110px", padding: "2px 8px", borderRadius: "8px", background: "#ffffff", font: "800 11px var(--font-manrope)", letterSpacing: ".1em", color: "#7b3f22", textAlign: "center" }}>{l.kind}</span>
                          <span style={{ flex: 1, display: "flex", flexDirection: "column", minWidth: "160px" }}>
                            <strong style={{ fontSize: "16px" }}>{l.name}</strong>
                            {l.note && <span style={{ fontSize: "12px", color: "#5a4a3c" }}>{l.note}</span>}
                          </span>
                          <strong style={{ fontSize: "16px", whiteSpace: "nowrap" }}>{l.price}</strong>
                          {l.remove ? (
                            <a href={l.remove} aria-label={`Убрать: ${l.name}`} style={{ width: "32px", height: "32px", display: "inline-flex", alignItems: "center", justifyContent: "center", borderRadius: "8px", background: "#ffffff", textDecoration: "none", fontWeight: 800 }}>
                              ×
                            </a>
                          ) : (
                            <span style={{ width: "32px" }} />
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </section>
                <section className="card">
                  <h2 className="h2">Правила этой бани</h2>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: "8px 24px" }}>
                    <div className="row">
                      <span>Бесплатная отмена</span>
                      <strong>раньше чем за {c.freeBeforeHours} ч</strong>
                    </div>
                    <div className="row">
                      <span>
                        Отмена за {c.freeBeforeHours}–{c.lateBeforeHours} ч / менее {c.lateBeforeHours} ч
                      </span>
                      <strong>
                        удержим {c.midRetainBp / 100} % / {c.lateRetainBp / 100} %
                      </strong>
                    </div>
                    {bath.cleaningFee > 0 && (
                      <div className="row">
                        <span>Сдать грязной</span>
                        <strong>−{rub(bath.cleaningFee)} из залога</strong>
                      </div>
                    )}
                    <div className="row">
                      <span>Приёмка и сдача</span>
                      <strong>акт с фото в кабинете</strong>
                    </div>
                  </div>
                  <StepOneNext nextBase={self({ comment: "" }, session ? 3 : 2)} initialComment={cart.comment} loggedIn={Boolean(session)} />
                </section>
              </>
            )}

            {step === 2 && (
              <section className="card" style={{ maxWidth: "520px" }}>
                <h1 style={{ margin: 0, fontSize: "28px", fontWeight: 800 }}>Вход по номеру телефона</h1>
                <span style={{ fontSize: "16px", lineHeight: "22px", color: "#5a4a3c" }}>Отдельная регистрация не нужна: аккаунт создастся сам. В личном кабинете будут заказ, чат и видеоинструкция к бане.</span>
                <LoginForm next={self({}, 3)} />
                <a href={self({}, 1)} className="ghost" style={{ display: "inline-flex", alignItems: "center", alignSelf: "flex-start", textDecoration: "none" }}>
                  Назад
                </a>
              </section>
            )}

            {step === 3 && (
              <>
                <h1 style={{ margin: 0, fontSize: "32px", fontWeight: 800 }}>Оплата</h1>
                <section className="card" data-testid="cancellation-scale">
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: "8px" }}>
                    <h2 className="h2">Если планы изменятся</h2>
                    <span style={{ fontSize: "14px", color: "#5a4a3c" }}>доставка {short(deliveryAt)}</span>
                  </div>
                  {[
                    { tag: "БЕСПЛАТНО", when: `до ${short(sched.freeUntil)}`, what: `больше ${c.freeBeforeHours} ч до доставки — отмена бесплатно`, sum: `вернём ${rub(total)}`, bg: "#e5f4e4", fg: "#2f5a3a" },
                    { tag: `УДЕРЖИМ ${c.midRetainBp / 100} %`, when: `${short(sched.freeUntil)} – ${short(sched.midUntil)}`, what: `от ${c.freeBeforeHours} до ${c.lateBeforeHours} ч до доставки`, sum: `−${rub(sched.midRetained)}`, bg: "#f9eeda", fg: "#7b5a12" },
                    { tag: `УДЕРЖИМ ${c.lateRetainBp / 100} %`, when: `после ${short(sched.midUntil)}`, what: `менее ${c.lateBeforeHours} ч до доставки`, sum: `−${rub(sched.lateRetained)}`, bg: "#fbebeb", fg: "#8a2c2c" },
                  ].map((r) => (
                    <div key={r.tag} style={{ display: "flex", alignItems: "center", gap: "12px", padding: "12px 14px", borderRadius: "12px", background: r.bg, flexWrap: "wrap" }}>
                      <span style={{ minWidth: "120px", font: "800 11px var(--font-manrope)", letterSpacing: ".1em", color: r.fg }}>{r.tag}</span>
                      <span style={{ flex: 1, display: "flex", flexDirection: "column", fontSize: "14px", minWidth: "180px" }}>
                        <strong>{r.when}</strong>
                        <span style={{ color: "#5a4a3c", fontSize: "14px" }}>{r.what}</span>
                      </span>
                      <strong style={{ color: r.fg }}>{r.sum}</strong>
                    </div>
                  ))}
                  <span style={{ fontSize: "14px", color: "#5a4a3c" }}>Отменить можно в личном кабинете в один клик. Залог в любом случае разморозим полностью. Время — московское.</span>
                </section>
                <section className="card">
                  <h2 className="h2">Что произойдёт с деньгами</h2>
                  <div style={{ display: "flex", flexDirection: "column", gap: "8px", fontSize: "14px", lineHeight: "20px" }}>
                    <span>
                      <strong>{rub(total)}</strong> спишем сейчас. Владелец получит деньги только после того, как вы приняли баню.
                    </span>
                    <span>
                      <strong>{rub(deposit)}</strong> залог: заморозим на карте и разморозим после сдачи бани.
                    </span>
                    {cart.bather && (
                      <span>
                        <strong>0 ₽</strong> за банщика сейчас. Его цену вы утвердите и оплатите позже в личном кабинете.
                      </span>
                    )}
                  </div>
                </section>
                <PayStep payload={payload} total={total} bonusBalance={bonus} backHref={self({}, 1)} certs={certs.map((c) => ({ id: c.id, code: c.code, balance: c.balance }))} marketing={marketing} />
              </>
            )}
          </div>

          <aside style={{ flex: "1 1 360px", minWidth: "300px", position: "sticky", top: "16px", display: "flex", flexDirection: "column", gap: "10px", padding: "24px", borderRadius: "20px", background: "#f6f3ee", boxShadow: "0 1px 2px rgba(21,38,59,.08), 0 6px 20px rgba(21,38,59,.08)" }} aria-label="Ваш заказ" data-testid="checkout-summary">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
              <h2 className="h2">Ваш заказ</h2>
              <span style={{ fontSize: "14px", color: "#5a4a3c" }}>
                {short(deliveryAt).split(",")[0]} – {short(pickupAt).split(",")[0]} · {daily ? `${days} ${plural(days, "день", "дня", "дней")}` : `${days} ч`}
              </span>
            </div>
            <span className="tag">{bath.title.toUpperCase()}</span>
            <div className="row">
              <span>Аренда, {rentLabel(main)}</span>
              <span>{rub(main.quote.rental.total)}</span>
            </div>
            <div className="row">
              <span>{q.self ? "Самовывоз" : `Доставка и забор${km !== null ? `, ${km} км` : ""}`}</span>
              <span>{rub(main.quote.deliveryTotal)}</span>
            </div>
            {also.map((p) => (
              <div key={p.bath.id} style={{ display: "contents" }}>
                <span className="tag" style={{ marginTop: "4px" }}>
                  {p.bath.title.toUpperCase()}
                </span>
                <div className="row">
                  <span>{p.bath.title}</span>
                  <span>{rub(p.quote.orderTotal)}</span>
                </div>
              </div>
            ))}
            {main.chosen.length + main.brand.length > 0 && (
              <>
                <span className="tag" style={{ marginTop: "4px" }}>
                  ДОПЫ
                </span>
                {main.brand.map((b) => (
                  <div key={b.code} className="row">
                    <span>
                      {b.title}
                      {b.qty > 1 ? ` × ${b.qty}` : ""}
                    </span>
                    <span>{rub(b.price * b.qty)}</span>
                  </div>
                ))}
                {main.chosen.map((e) => (
                  <div key={e.id} className="row">
                    <span>
                      {e.title}
                      {e.qty > 1 ? ` × ${e.qty}` : ""}
                    </span>
                    <span>{rub(e.price * e.qty)}</span>
                  </div>
                ))}
              </>
            )}
            {gift && (
              <div className="row" style={{ color: "#3e6a4a", fontWeight: 700 }} data-testid="checkout-gift">
                <span>🎁 {gift.title}</span>
                <span>{gift.amount ? `−${rub(gift.amount)}` : "0 ₽"}</span>
              </div>
            )}
            {cart.bather && (
              <>
                <span className="tag" style={{ marginTop: "4px" }}>
                  БАНЩИК
                </span>
                <div className="row">
                  <span>Заявка на банщика</span>
                  <span style={{ color: "#7b3f22" }}>позже</span>
                </div>
              </>
            )}
            <div className="row" style={{ fontSize: "18px", fontWeight: 800, paddingTop: "10px", borderTop: "1px solid #e6e0d6", marginTop: "4px" }}>
              <span>К оплате сейчас</span>
              <span data-testid="checkout-total">{rub(total)}</span>
            </div>
            <div className="row" style={{ color: "#3e6a4a", fontWeight: 700 }}>
              <span>Залог — заморозим</span>
              <span>{rub(deposit)}</span>
            </div>
            <span style={{ fontSize: "12px", lineHeight: "17px", color: "#5a4a3c" }}>Комиссия сервиса уже в цене. Телефоны откроются вам и владельцу за {DEFAULT_SETTINGS.timers.phonesOpenBeforeHours} часа до доставки — до этого все вопросы через чат.</span>
          </aside>
        </div>
      </div>
    </main>
  );
}
