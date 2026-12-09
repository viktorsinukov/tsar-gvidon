import type { Metadata } from "next";
import { prisma } from "@gvidon/db";
import { LEGAL_FORMS, maskPhone } from "@gvidon/shared";
import { decryptFieldText } from "@gvidon/shared/server";
import { DRIVER_DOCS, VEHICLE_DOCS, docsOf } from "@/server/drivers";
import { keyring } from "@/server/keyring";
import { DriverDecision } from "./DriverDecision";
import { guardPage } from "@/server/staff";

export const metadata: Metadata = { title: "Водители" };

const STATUS: Record<string, string> = { pending: "на проверке", verified: "проверен", rejected: "возвращён", blocked: "заблокирован" };

function vin(v: { id: string; vinEnc: Uint8Array | null }) {
  if (!v.vinEnc) return "—";
  try {
    return decryptFieldText(keyring(), v.vinEnc, `vin:${v.id}`);
  } catch {
    return "не расшифровывается";
  }
}

/** Проверка водителей и транспорта: документы, VIN (расшифровывается только здесь), решение с причиной. */
export default async function AdminDrivers() {
  await guardPage("moderation.view");
  const drivers = await prisma.driverProfile.findMany({
    where: { OR: [{ status: "pending" }, { user: { vehicles: { some: { status: "pending" } } } }] },
    orderBy: { createdAt: "asc" },
    take: 50,
    include: { user: { select: { id: true, name: true, phone: true, vehicles: { orderBy: { createdAt: "asc" } } } } },
  });
  const docs = await Promise.all(drivers.map(async (d) => ({ own: await docsOf(d.userId, null), vehicles: await Promise.all(d.user.vehicles.map((v) => docsOf(d.userId, v.id))) })));
  return (
    <>
      <h1 className="font-display mb-6 text-3xl text-navy">Проверка водителей</h1>
      {drivers.length === 0 ? (
        <p className="text-ink/70">Очередь пуста.</p>
      ) : (
        <div className="flex flex-col gap-6" data-testid="drivers-queue">
          {drivers.map((d, i) => (
            <article key={d.userId} className="flex flex-col gap-3 rounded-2xl border border-navy/10 p-5" data-testid="driver-card">
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="text-lg font-semibold text-navy">{d.user.name ?? "Без имени"}</h2>
                <span className="text-sm">{maskPhone(d.user.phone)}</span>
                <span className="rounded-full bg-paper px-2 py-0.5 text-xs">{STATUS[d.status]}</span>
              </div>
              <p className="text-sm">
                {LEGAL_FORMS[d.legalForm]}, ИНН {d.inn} · база {d.cityName}, радиус {d.radiusKm} км · стаж {d.experienceYears} лет · BE: {d.hasBE ? "да" : "нет"}
              </p>
              <DocGrid types={DRIVER_DOCS} docs={docs[i]?.own ?? []} />
              {d.status !== "verified" && <DriverDecision url={`/api/admin/drivers/${d.userId}`} approveLabel="Допустить водителя" testId="driver-decision" block />}
              {d.user.vehicles.map((v, j) => (
                <div key={v.id} className="flex flex-col gap-2 rounded-xl bg-paper p-3" data-testid="vehicle-card">
                  <p className="text-sm">
                    <b>
                      {v.kind === "car" ? "Машина" : "Прицеп"} {v.brand} {v.model}, {v.year}
                    </b>{" "}
                    · {v.plate} · VIN {vin(v)} · {STATUS[v.status]}
                    {v.kind === "car" && ` · фаркоп ${v.towbar ? "да" : "нет"} · прицеп до ${v.maxTrailerKg ?? "?"} кг · ОСАГО до ${v.osagoUntil?.toLocaleDateString("ru-RU") ?? "—"}`}
                  </p>
                  <DocGrid types={VEHICLE_DOCS} docs={docs[i]?.vehicles[j] ?? []} />
                  {v.status === "pending" && <DriverDecision url={`/api/admin/vehicles/${v.id}`} approveLabel="Транспорт проверен" testId="vehicle-decision" />}
                </div>
              ))}
            </article>
          ))}
        </div>
      )}
    </>
  );
}

function DocGrid({ types, docs }: { types: Record<string, string>; docs: { id: string; docType: string; url: string }[] }) {
  return (
    <ul className="flex flex-wrap gap-3 text-xs">
      {Object.entries(types).map(([t, label]) => {
        const d = docs.find((x) => x.docType === t);
        return (
          <li key={t} className="flex flex-col items-center gap-1">
            {d ? (
              <a href={d.url} target="_blank" rel="noopener noreferrer">
                {/* eslint-disable-next-line @next/next/no-img-element -- документ отдаёт API только модератору */}
                <img src={d.url} alt={label} className="h-16 w-24 rounded object-cover" />
              </a>
            ) : (
              <span className="flex h-16 w-24 items-center justify-center rounded border border-dashed border-navy/20 text-ink/70">нет</span>
            )}
            <span>{label}</span>
          </li>
        );
      })}
    </ul>
  );
}
