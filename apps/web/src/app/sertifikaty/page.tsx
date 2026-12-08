import type { Metadata } from "next";
import { prisma } from "@gvidon/db";
import { maskPhone } from "@gvidon/shared";
import { currentSession } from "@/server/session";
import { GiftForm } from "./GiftForm";

export const metadata: Metadata = {
  title: "Подарочный сертификат на баню с доставкой",
  description: "Баня в подарок: любая сумма, сертификат закрепится за номером получателя. Получатель выберет баню, чан, допы или банщика — целиком или частями, в течение года.",
  alternates: { canonical: "/sertifikaty" },
};
export const dynamic = "force-dynamic";

const STEPS = [
  ["Вы оплачиваете", "и указываете телефон получателя и почту для открытки"],
  ["Получатель узнаёт", "SMS в выбранное время и открытка с кодом на почту"],
  ["Входит по номеру", "сертификат уже ждёт во вкладке «Сертификаты» — ничего вводить не нужно"],
  ["Выбирает баню", "любую баню на удобные даты, в течение года; не хватит — доплатит картой"],
] as const;

/** «Подарить сертификат» по прототипу «1с». */
export default async function GiftPage() {
  const s = await currentSession();
  const me = s ? await prisma.user.findUnique({ where: { id: s.userId }, select: { phone: true, name: true } }) : null;
  return (
    <main className="p-GiftCert" style={{ fontFamily: "var(--font-manrope), sans-serif", color: "#15263b", background: "#ffffff" }}>
      <header style={{ background: "#15263b", color: "#f3e9d8" }}>
        <div style={{ maxWidth: "1240px", margin: "0 auto", padding: "16px 24px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px" }}>
          <a href="/" style={{ fontFamily: "var(--font-monomakh), serif", fontSize: "26px", color: "#f3e9d8", textDecoration: "none" }}>
            Царь Гвидон
          </a>
          <a href="/account/certificates" style={{ color: "#f3e9d8", fontWeight: 700, textDecoration: "none" }}>
            Мои сертификаты
          </a>
        </div>
      </header>
      <div style={{ maxWidth: "1240px", margin: "0 auto", padding: "32px 24px 56px", display: "flex", flexDirection: "column", gap: "24px" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
          <span className="tag">ПОДАРОЧНЫЙ СЕРТИФИКАТ</span>
          <h1 style={{ margin: 0, fontFamily: "var(--font-monomakh), serif", fontWeight: 400, fontSize: "56px", lineHeight: "58px" }}>Баня в подарок</h1>
          <p style={{ margin: 0, fontSize: "18px", lineHeight: "28px", color: "#5a4a3c", maxWidth: "720px" }}>Любая сумма — получатель потратит её на баню, чан, допы или банщика, целиком или частями. Укажите телефон получателя: сертификат закрепится за этим номером, даже если у человека ещё нет профиля.</p>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(220px, 100%), 1fr))", gap: "12px" }}>
          {STEPS.map(([t, d], i) => (
            <div key={t} className="card" style={{ padding: "16px", gap: "4px" }}>
              <strong style={{ fontSize: "22px", color: "#9a5b34" }}>{i + 1}</strong>
              <strong>{t}</strong>
              <span className="muted" style={{ fontSize: "13px", lineHeight: "19px" }}>
                {d}
              </span>
            </div>
          ))}
        </div>
        <GiftForm loggedIn={Boolean(s)} buyerPhone={me?.phone ? maskPhone(me.phone) : ""} buyerName={me?.name ?? ""} />
      </div>
    </main>
  );
}
