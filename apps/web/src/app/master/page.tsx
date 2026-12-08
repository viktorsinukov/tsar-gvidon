import type { Metadata } from "next";
import { prisma } from "@gvidon/db";
import { BRINGS, batherRating, requireBather, servicesOf } from "@/server/bathers";
import { payoutDetails } from "@/server/payoutDetails";
import { PayoutDetailsForm } from "@/components/money/PayoutDetailsForm";
import { rub } from "@/lib/format";
import { MasterProfileForm } from "./ProfileClient";

export const metadata: Metadata = { title: "Анкета и профиль банщика" };

/** Прототип «10.0 Анкета и профиль»: как меня видят клиенты, о себе, услуги, где и когда, выплаты, правила. */
export default async function MasterProfile() {
  const b = await requireBather();
  if (!b) return null;
  const uid = b.session.userId;
  const [user, rating, details] = await Promise.all([prisma.user.findUnique({ where: { id: uid }, select: { name: true } }), batherRating([uid]), payoutDetails(uid, "bather")]);
  const p = b.profile;
  const services = servicesOf(p.services);
  const r = rating.get(uid);
  return (
    <>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "12px" }}>
        <h1 className="ch">Анкета и профиль</h1>
        <span className={p.status === "verified" ? "pill ok" : "pill wait"}>{p.status === "verified" ? "профиль опубликован" : "профиль на проверке"}</span>
      </div>
      <section className="card" style={{ background: "#fbf3e0", border: "1.5px solid #c9962f" }} aria-label="Как меня видят клиенты" data-testid="master-preview">
        <span className="tag">КАК МЕНЯ ВИДЯТ КЛИЕНТЫ</span>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "14px", alignItems: "center" }}>
          <div className="ph" style={{ width: "70px", height: "70px", borderRadius: "50%" }}>
            ФОТО
          </div>
          <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: "2px" }}>
            <strong style={{ fontSize: "19px" }}>{user?.name}</strong>
            <span className="muted" style={{ fontSize: "13px" }}>
              {p.title} · {p.experienceYears} лет · {p.cityName}
            </span>
            <span style={{ fontSize: "13px" }}>{r ? `★ ${r.avg.toLocaleString("ru-RU")} · ${r.count} отзывов` : "пока без отзывов"}</span>
          </div>
          {services.length > 0 && <span style={{ fontSize: "14px" }}>от {rub(Math.min(...services.map((x) => x.priceFrom)) * 100)}</span>}
        </div>
        {p.about && <p style={{ margin: 0, fontSize: "14px" }}>{p.about}</p>}
      </section>
      <MasterProfileForm initial={{ name: user?.name ?? "", title: p.title, city: p.cityName, experienceYears: p.experienceYears, about: p.about ?? "", services, brings: p.brings, days: p.days, fromMinute: p.fromMinute, toMinute: p.toMinute, radiusKm: p.radiusKm }} allBrings={BRINGS} />
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(380px, 100%), 1fr))", gap: "16px" }}>
        <section className="card" aria-label="Выплаты">
          <h2>Выплаты</h2>
          <p style={{ margin: 0, fontSize: "14px" }} data-testid="payout-details">
            {details?.masked || "Реквизиты не указаны — выплаты придут, как только вы их добавите."}
          </p>
          <span className="muted" style={{ fontSize: "13px" }}>
            Раз в 14 дней, минус 10 % комиссии сервиса.
          </span>
          <PayoutDetailsForm role="bather" hasDetails={Boolean(details?.masked)} />
        </section>
        <section className="card" style={{ background: "#fbebeb" }} aria-label="Правила">
          <h2>Правила</h2>
          <p style={{ margin: 0, fontSize: "14px", lineHeight: "20px" }}>Подтвердили выезд и не приехали — штраф и блокировка заявок. Контакты клиента — только за 3 часа до визита, оплата только через сервис.</p>
        </section>
      </div>
    </>
  );
}
