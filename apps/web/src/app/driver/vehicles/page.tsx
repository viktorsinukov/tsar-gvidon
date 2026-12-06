import type { Metadata } from "next";
import { prisma } from "@gvidon/db";
import { VEHICLE_DOCS, docsOf, requireDriver } from "@/server/drivers";
import { DocUpload } from "@/components/drivers/DocUpload";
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
    <div className="flex max-w-3xl flex-col gap-6">
      <h1 className="font-display text-3xl text-navy">Транспорт</h1>
      {vehicles.map((v, i) => (
        <article key={v.id} className="flex flex-col gap-3 rounded-2xl border border-navy/10 bg-white p-4" data-testid="vehicle">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="font-semibold text-navy">
              {v.kind === "car" ? "Машина" : "Прицеп"}: {v.brand} {v.model}, {v.year}
            </h2>
            <span className="rounded-full bg-paper px-2 py-0.5 text-xs" data-testid="vehicle-status">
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
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold text-navy">Добавить транспорт</h2>
        <VehicleForm />
      </section>
    </div>
  );
}
