import type { Metadata } from "next";
import { prisma } from "@gvidon/db";
import { DRIVER_DOCS, docsOf, requireDriver } from "@/server/drivers";
import { payoutDetails } from "@/server/payoutDetails";
import { DocUpload } from "@/components/drivers/DocUpload";
import { DriverTabs } from "@/components/drivers/DriverTabs";
import { ProfileForm } from "@/components/drivers/ProfileForm";
import { PayoutDetailsForm } from "@/components/money/PayoutDetailsForm";

export const metadata: Metadata = { title: "Профиль водителя" };

const STATUS: Record<string, string> = { pending: "на проверке", verified: "проверен", rejected: "нужно исправить", blocked: "заблокирован" };
const PILL: Record<string, string> = { pending: "pill wait", verified: "pill ok", rejected: "pill bad", blocked: "pill bad" };

/** Прототип «8.1»: документы водителя, база и радиус, реквизиты для выплат, правило о срывах. */
export default async function DriverProfile() {
  const d = await requireDriver();
  if (!d) return null;
  const [p, docs, user, details] = await Promise.all([
    prisma.driverProfile.findUniqueOrThrow({ where: { userId: d.session.userId } }),
    docsOf(d.session.userId, null),
    prisma.user.findUnique({ where: { id: d.session.userId }, select: { name: true } }),
    payoutDetails(d.session.userId, "driver"),
  ]);
  return (
    <>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "12px" }}>
        <h1 className="ch">Профиль и транспорт</h1>
        <span className={PILL[p.status]} data-testid="driver-verification">
          {STATUS[p.status]}
        </span>
      </div>
      <DriverTabs on="profile" />
      {p.moderationNote && p.status === "rejected" && (
        <p className="card" style={{ background: "#fbf3e0", borderColor: "#efdcae", color: "#7b5a12" }}>
          Замечание модератора: {p.moderationNote}
        </p>
      )}
      <div className="grid4">
        <div className="kpi">
          <span>ИМЯ</span>
          <strong style={{ fontSize: "18px" }}>{user?.name ?? "—"}</strong>
        </div>
        <div className="kpi">
          <span>ГОРОД И РАДИУС</span>
          <strong style={{ fontSize: "18px" }}>
            {p.cityName}, {p.radiusKm} км
          </strong>
        </div>
        <div className="kpi">
          <span>КАТЕГОРИЯ</span>
          <strong style={{ fontSize: "18px" }}>{p.hasBE ? "BE" : "B"}</strong>
          <small>стаж {p.experienceYears} лет</small>
        </div>
        <div className="kpi">
          <span>СРЫВЫ</span>
          <strong style={{ fontSize: "18px" }}>{p.noShowCount}</strong>
          <small>после 2 — блокировка</small>
        </div>
      </div>
      <section className="card">
        <h2>Документы водителя</h2>
        <p className="muted" style={{ marginTop: 0, fontSize: "14px" }}>
          Видны только вам и модератору. Фото перекодируются, метаданные (геолокация, модель телефона) удаляются. Проверка документов и авто — до 24 часов.
        </p>
        <DocUpload types={DRIVER_DOCS} docs={docs} locked={p.status === "verified"} />
      </section>
      <section className="card">
        <h2>База и радиус</h2>
        <ProfileForm city={p.cityName} radiusKm={p.radiusKm} />
      </section>
      <section className="card">
        <h2>Реквизиты для выплат</h2>
        <PayoutDetailsForm role="driver" hasDetails={Boolean(details?.masked)} />
      </section>
      <p className="card" style={{ fontSize: "14px" }}>
        <b>Правило:</b> взяли заказ и не приехали — штраф из выплат, после 2 срывов — блокировка. <a href="/legal/rules-driver">Правила для водителей</a>
      </p>
    </>
  );
}
