import { marketingOffer } from "@/server/marketing";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { prisma } from "@gvidon/db";
import { maskPhone, notifyEnabled } from "@gvidon/shared";
import { DeleteAccount } from "@/components/account/DeleteAccount";
import { PushToggle } from "@/components/account/PushToggle";
import { CopyButton } from "@/components/referral/CopyButton";
import { pushPublicKey } from "@/server/push";
import { currentSession } from "@/server/session";
import { bonusBalance } from "@/server/referral";
import { spendable } from "@/server/certificates";
import { dayMon, rub } from "@/lib/format";
import { ProfileForm } from "./ProfileForm";
import { RolePanel } from "./RolePanel";

export const metadata: Metadata = { title: "Бонусы и профиль" };
export const dynamic = "force-dynamic";

/** Прототип «7.4 Бонусы и профиль»: скидки за отзывы, сертификаты, бонусы, приглашение друга, профиль и роли. */
export default async function AccountPage() {
  const s = await currentSession();
  if (!s) redirect("/login");
  const [bonus, certs, user, gifts, marketing] = await Promise.all([
    bonusBalance(s.userId),
    spendable(s.userId),
    prisma.user.findUniqueOrThrow({ where: { id: s.userId }, select: { name: true, email: true, defaultAddress: true, notifyOff: true, referralCode: true } }),
    prisma.reviewGift.findMany({ where: { clientId: s.userId, usedOrderId: null }, orderBy: { createdAt: "asc" }, select: { kind: true, ownerId: true, createdAt: true } }),
    marketingOffer(s.userId),
  ]);
  const owners = await prisma.user.findMany({ where: { id: { in: gifts.map((g) => g.ownerId) } }, select: { id: true, name: true } });
  const gift = gifts[0];
  const certSum = certs.reduce((a, c) => a + c.balance, 0);
  const url = `${process.env.APP_ORIGIN ?? "http://localhost:3000"}/r/${user.referralCode}`;
  const card = { textDecoration: "none" } as const;
  return (
    <>
      <h1 className="ch">Бонусы и профиль</h1>
      <span className="muted" data-testid="masked-phone">
        {maskPhone(s.phone)}
      </span>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "16px" }}>
        <div className="kpi" style={{ background: "#fbf3e0", border: "1.5px solid #c9962f" }}>
          <span>{gift?.kind === "brooms" ? "ПОДАРОК ЗА ОТЗЫВ" : "СКИДКИ ЗА ОТЗЫВЫ"}</span>
          <strong data-testid="gift-discount">{gift ? (gift.kind === "discount10" ? "10 %" : "веники") : "—"}</strong>
          <small>{gift ? `у владельца «${owners.find((o) => o.id === gift.ownerId)?.name ?? "бани"}» · на следующий заказ` : "оставьте отзыв о бане — многие владельцы дарят скидку"}</small>
        </div>
        <a className="kpi" href="/account/certificates" style={card}>
          <span>НА СЕРТИФИКАТАХ</span>
          <strong>{rub(certSum)}</strong>
          <small>{certs[0] ? `${certs[0].code}${certs[0].expiresAt ? ` · до ${dayMon(new Date(certs[0].expiresAt))}` : ""}` : "сертификатов нет"}</small>
        </a>
        <div className="kpi">
          <span>БОНУСНЫЙ БАЛАНС</span>
          <strong data-testid="bonus-balance">{rub(bonus)}</strong>
          <small>за друзей · только на заказы</small>
        </div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(380px, 100%), 1fr))", gap: "16px" }}>
        <section className="card" aria-label="Сертификат в подарок">
          <h2>Сертификат в подарок</h2>
          <p style={{ margin: 0, fontSize: "14px", lineHeight: "20px" }}>Любая сумма, рекомендуем от 10 000 ₽. Указываете телефон получателя — сертификат закрепится за этим номером, даже если у человека ещё нет профиля.</p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
            <a className="pbtn" href="/sertifikaty">
              Подарить сертификат
            </a>
            <a className="pbtn line" href="/account/certificates">
              Мои сертификаты
            </a>
          </div>
        </section>
        <section className="card" aria-label="Пригласи друга">
          <h2>Пригласи друга</h2>
          <p style={{ margin: 0, fontSize: "14px", lineHeight: "20px" }}>Вам — 1 000 ₽ на бонусный баланс после первого заказа друга. Бонусы не выводятся, ими можно платить за бани и чаны.</p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" }}>
            <code style={{ flex: "1 1 220px", minWidth: 0, display: "flex", alignItems: "center", minHeight: "44px", padding: "0 12px", borderRadius: "12px", background: "#ffffff", font: "800 14px var(--font-manrope)", overflowWrap: "anywhere" }}>{url.replace(/^https?:\/\//, "")}</code>
            <CopyButton text={url} />
          </div>
          <a href="/account/referral" style={{ fontWeight: 800, fontSize: "14px" }}>
            Подробнее о приглашениях
          </a>
        </section>
      </div>
      <ProfileForm initial={{ name: user.name ?? "", email: user.email ?? "", defaultAddress: user.defaultAddress ?? "", statusNotify: notifyEnabled(user.notifyOff, "order_status", "sms"), marketing: marketing.consented }} phone={maskPhone(s.phone)} consentBonus={marketing.bonus} />

      <section className="card" aria-label="Роли и кабинеты">
        <h2>Роли и кабинеты</h2>
        <RolePanel roles={s.roles} activeRole={s.activeRole} />
        <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
          {s.roles.includes("owner") ? (
            <a className="pbtn dark" href="/owner">
              Кабинет владельца
            </a>
          ) : (
            <a className="pbtn line" href="/become-owner">
              Стать владельцем
            </a>
          )}
          {s.roles.includes("driver") ? (
            <a className="pbtn dark" href="/driver">
              Кабинет водителя
            </a>
          ) : (
            <a className="pbtn line" href="/become-driver">
              Стать водителем
            </a>
          )}
          {s.roles.includes("bather") ? (
            <a className="pbtn dark" href="/master">
              Кабинет банщика
            </a>
          ) : (
            <a className="pbtn line" href="/become-bather">
              Стать банщиком
            </a>
          )}
        </div>
      </section>
      <section className="card" aria-label="Уведомления и аккаунт">
        <h2>Уведомления и аккаунт</h2>
        <PushToggle publicKey={pushPublicKey()} />
        <a href="/account/notifications" style={{ fontWeight: 800, fontSize: "14px" }} data-testid="notify-settings-link">
          Настройки уведомлений
        </a>
        <DeleteAccount />
      </section>
    </>
  );
}
