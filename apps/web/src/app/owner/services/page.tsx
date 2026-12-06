import type { Metadata } from "next";
import { prisma } from "@gvidon/db";
import { BOOST, SERVICES, TARIFF_INFO, type ServiceCode } from "@gvidon/shared";
import { requireOwner } from "@/server/owner";
import { dt, rub } from "@/lib/format";
import { BoostButton, ServiceToggle, TariffActions } from "./ServicesClient";

export const metadata: Metadata = { title: "Платные услуги" };

export default async function OwnerServices() {
  const owner = await requireOwner();
  if (!owner) return null;
  const uid = owner.session.userId;
  const now = new Date();
  const [partner, services, baths] = await Promise.all([
    prisma.partnerProfile.findUniqueOrThrow({ where: { userId: uid }, select: { tariff: true, brandRequestedAt: true } }),
    prisma.ownerService.findMany({ where: { ownerId: uid }, select: { code: true, active: true } }),
    prisma.bath.findMany({ where: { ownerId: uid, status: "published" }, select: { id: true, title: true } }),
  ]);
  const boosts = await prisma.bathBoost.findMany({ where: { bathId: { in: baths.map((b) => b.id) }, endsAt: { gt: now } }, select: { bathId: true, endsAt: true } });
  const boostUntil = new Map<string, Date>();
  for (const b of boosts) if (!boostUntil.has(b.bathId) || (boostUntil.get(b.bathId) as Date) < b.endsAt) boostUntil.set(b.bathId, b.endsAt);
  const active = new Set(services.filter((s) => s.active).map((s) => s.code));

  return (
    <>
      <h1 className="font-display mb-6 text-3xl text-navy">Тарифы и платные услуги</h1>
      <section className="mb-10 grid gap-4 md:grid-cols-3" data-testid="tariffs">
        {(Object.entries(TARIFF_INFO) as [keyof typeof TARIFF_INFO, (typeof TARIFF_INFO)[keyof typeof TARIFF_INFO]][]).map(([code, t]) => (
          <div key={code} className={`flex flex-col gap-2 rounded-2xl p-5 ${partner.tariff === code ? "border-2 border-navy bg-white" : "border border-navy/10 bg-white"}`} data-testid={`tariff-${code}`}>
            <h2 className="text-lg font-semibold text-navy">{t.title}</h2>
            <p className="text-2xl font-semibold">{t.commission}</p>
            <ul className="text-sm text-ink/70">
              {t.features.map((f) => (
                <li key={f}>✓ {f}</li>
              ))}
            </ul>
            <TariffActions code={code} current={partner.tariff} brandRequested={partner.brandRequestedAt !== null} />
          </div>
        ))}
      </section>

      <section className="mb-10">
        <h2 className="mb-3 text-lg font-semibold text-navy">Услуги (списываются из выплат)</h2>
        <ul className="flex flex-col gap-2" data-testid="services">
          {(Object.entries(SERVICES) as [ServiceCode, (typeof SERVICES)[ServiceCode]][]).map(([code, s]) => (
            <li key={code} className="flex flex-wrap items-center gap-3 rounded-xl border border-navy/10 bg-white p-3 text-sm">
              <div className="min-w-0 flex-1">
                <p className="font-medium">{s.title}</p>
                <p className="text-ink/60">{s.hint}</p>
              </div>
              <span>{s.price ? `${rub(s.price)} / мес` : "бесплатно"}</span>
              <ServiceToggle code={code} active={active.has(code)} title={s.title} />
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2 className="mb-3 text-lg font-semibold text-navy">
          {BOOST.title} — {rub(BOOST.price)}
        </h2>
        {baths.length === 0 ? (
          <p className="text-sm text-ink/70">Доступно для опубликованных бань.</p>
        ) : (
          <ul className="flex flex-col gap-2" data-testid="boosts">
            {baths.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-navy/10 bg-white p-3 text-sm">
                <span className="flex-1 font-medium">{b.title}</span>
                {boostUntil.has(b.id) && <span className="text-emerald-800">поднята до {dt(boostUntil.get(b.id) as Date)}</span>}
                <BoostButton bathId={b.id} title={b.title} extend={boostUntil.has(b.id)} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
