import type { Metadata } from "next";
import { prisma } from "@gvidon/db";
import { DRIVER_DOCS, docsOf, requireDriver } from "@/server/drivers";
import { DocUpload } from "@/components/drivers/DocUpload";
import { ProfileForm } from "@/components/drivers/ProfileForm";

export const metadata: Metadata = { title: "Документы водителя" };

const STATUS: Record<string, string> = { pending: "на проверке", verified: "проверен", rejected: "нужно исправить", blocked: "заблокирован" };

export default async function DriverProfile() {
  const d = await requireDriver();
  if (!d) return null;
  const [p, docs] = await Promise.all([prisma.driverProfile.findUniqueOrThrow({ where: { userId: d.session.userId } }), docsOf(d.session.userId, null)]);
  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="font-display text-3xl text-navy">Документы и база</h1>
        <span className="rounded-full bg-paper px-3 py-1 text-sm" data-testid="driver-verification">
          {STATUS[p.status]}
        </span>
      </div>
      {p.moderationNote && p.status === "rejected" && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">Замечание модератора: {p.moderationNote}</p>}
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold text-navy">Документы</h2>
        <p className="text-sm text-ink/70">Видны только вам и модератору. Фото перекодируются, метаданные (геолокация, модель телефона) удаляются.</p>
        <DocUpload types={DRIVER_DOCS} docs={docs} locked={p.status === "verified"} />
      </section>
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold text-navy">База и радиус</h2>
        <ProfileForm city={p.cityName} radiusKm={p.radiusKm} />
      </section>
    </div>
  );
}
