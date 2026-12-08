import type { Metadata } from "next";
import { prisma } from "@gvidon/db";
import { VEHICLE_DOCS, docsOf, requireDriver } from "@/server/drivers";
import { DocUpload } from "@/components/drivers/DocUpload";
import { DriverTabs } from "@/components/drivers/DriverTabs";
import { OsagoForm, VehicleForm } from "@/components/drivers/VehicleForm";

export const metadata: Metadata = { title: "Транспорт" };

const STATUS: Record<string, string> = { pending: "на проверке", verified: "проверен", rejected: "нужно исправить", blocked: "заблокирован" };
const DRIVE: Record<string, string> = { fwd: "передний", rwd: "задний", awd: "полный" };
const day = (d: Date) => d.toLocaleDateString("ru-RU", { timeZone: "Europe/Moscow" });

/** Транспорт (ТЗ 7): машины и прицепы, фото, СТС, ОСАГО. VIN — только последние 4 знака. */
export default async function DriverVehicles() {
  const d = await requireDriver();
  if (!d) return null;
  const vehicles = await prisma.vehicle.findMany({ where: { driverId: d.session.userId }, orderBy: { createdAt: "asc" } });
  const docs = await Promise.all(vehicles.map((v) => docsOf(d.session.userId, v.id)));
  return (
    <>
      <h1 className="ch">Профиль и транспорт</h1>
      <DriverTabs on="vehicles" />
      <p className="muted" style={{ margin: 0 }}>
        По массе прицепа и приводу подбираем заказы: тяжёлые бани и бездорожье покажем только подходящим машинам. За 14 дней до конца ОСАГО напомним обновить полис.
      </p>
      {vehicles.map((v, i) => (
        <article key={v.id} className="card" style={{ display: "flex", flexDirection: "column", gap: "12px" }} data-testid="vehicle">
          <div className="flex flex-wrap items-center gap-3">
            <h2 style={{ margin: 0 }}>
              {v.kind === "car" ? "Машина" : "Прицеп"}: {v.brand} {v.model}, {v.year}
            </h2>
            <span className={v.status === "verified" ? "pill ok" : v.status === "pending" ? "pill wait" : "pill bad"} data-testid="vehicle-status">
              {STATUS[v.status]}
            </span>
          </div>
          <p className="text-sm text-ink/80">
            {v.plate}
            {v.color && ` · ${v.color}`}
            {v.vinLast4 && ` · VIN …${v.vinLast4}`}
            {v.kind === "car" && ` · фаркоп ${v.towbar ? "есть" : "нет"}`}
            {v.socket && " · розетка"}
            {v.maxTrailerKg && ` · прицеп до ${v.maxTrailerKg} кг`}
            {v.drive && ` · привод ${DRIVE[v.drive]}`}
          </p>
          {v.moderationNote && v.status === "rejected" && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">Замечание: {v.moderationNote}</p>}
          {v.kind === "car" && (
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <span>ОСАГО до: {v.osagoUntil ? day(v.osagoUntil) : "не указано"}</span>
              <OsagoForm vehicleId={v.id} />
            </div>
          )}
          <DocUpload types={VEHICLE_DOCS} docs={docs[i] ?? []} vehicleId={v.id} />
        </article>
      ))}
      <section className="card">
        <h2>+ Добавить транспорт</h2>
        <VehicleForm />
      </section>
    </>
  );
}
