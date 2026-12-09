import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { prisma } from "@gvidon/db";
import { BATH_TYPES, CHECKLIST, LEGAL_FORMS, formatHHMM, maskPhone, type ChecklistGroup } from "@gvidon/shared";
import { clientIp, hashIp } from "@/server/crypto";
import { bathView } from "@/server/owner";
import { audit, guardPage, staffState } from "@/server/staff";
import { StatusBadge } from "@/components/ui";
import { ModerationActions } from "./ModerationActions";

export const metadata: Metadata = { title: "Проверка бани" };
const WD = ["", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];

export default async function ModerationItem({ params }: { params: Promise<{ id: string }> }) {
  await guardPage("moderation.view");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const bath = await prisma.bath.findUnique({ where: { id }, include: { owner: { include: { partner: true } } } });
  if (!bath) notFound();
  const v = await bathView(bath);
  const st = await staffState();
  if (st.kind === "ok") {
    // Модератор видит ИНН и данные партнёра — просмотр фиксируется.
    await audit(st.session.userId, "moderation.bath.view", hashIp(clientIp(await headers())), {}, { type: "bath", id });
  }
  const partner = bath.owner.partner;
  const canModerate = st.kind === "ok" && st.perms.has("moderation.edit");

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="font-display text-3xl text-navy">{v.title}</h1>
        <StatusBadge status={v.status} />
        <span className="text-ink/70">{BATH_TYPES[v.type as keyof typeof BATH_TYPES]}</span>
      </div>

      <section className="grid gap-4 md:grid-cols-2">
        <div className="rounded-xl bg-paper p-4 text-sm">
          <h2 className="mb-2 font-semibold text-navy">Партнёр</h2>
          <p>Телефон: {maskPhone(bath.owner.phone)}</p>
          <p>Имя: {bath.owner.name ?? "—"}</p>
          <p>
            Статус: {partner ? LEGAL_FORMS[partner.legalForm] : "—"} · ИНН {partner?.inn ?? "—"}
          </p>
          <p>Проверка: {partner?.status === "pending" ? "новый — будет отмечен проверенным при публикации" : partner?.status}</p>
          <p>Оферта: {partner?.offerVersion ?? "—"}</p>
        </div>
        <div className="rounded-xl bg-paper p-4 text-sm">
          <h2 className="mb-2 font-semibold text-navy">Цены и условия</h2>
          <p>
            Сутки: {v.prices.day1?.toLocaleString("ru-RU")} / {v.prices.day2?.toLocaleString("ru-RU")} / {v.prices.day3plus?.toLocaleString("ru-RU")} ₽
          </p>
          <p>
            Почасовая:{" "}
            {v.hourly ? `от ${v.hourly.minHours} ч — ${v.hourly.packagePrice} ₽, доп. час ${v.hourly.extraHourPrice} ₽${v.hourly.reducedHourPrice !== null ? `, с 5 ч ${v.hourly.reducedHourPrice} ₽` : ""}` : "нет"}
          </p>
          <p>
            Залог {v.deposit?.toLocaleString("ru-RU")} ₽ · уборка {v.cleaningFee?.toLocaleString("ru-RU")} ₽
          </p>
          <p>
            Год {v.year} · до {v.capacity} чел. {v.sizeText && `· ${v.sizeText}`} {v.material && `· ${v.material}`} {v.weightKg && `· ${v.weightKg} кг`}
          </p>
        </div>
      </section>

      <section>
        <h2 className="mb-2 font-semibold text-navy">Фото ({v.photos.length})</h2>
        <div className="flex flex-wrap gap-3" data-testid="moderation-photos">
          {v.photos.map((p) => (
            // eslint-disable-next-line @next/next/no-img-element -- закрытые файлы, выдача с проверкой прав
            <img key={p.id} src={p.url} alt="Фото бани" className="h-32 w-44 rounded-lg object-cover" />
          ))}
        </div>
      </section>

      {v.description && (
        <section>
          <h2 className="mb-2 font-semibold text-navy">Описание</h2>
          <p className="whitespace-pre-line text-sm">{v.description}</p>
        </section>
      )}

      <section className="grid gap-4 text-sm md:grid-cols-3">
        <div>
          <h2 className="mb-2 font-semibold text-navy">Что внутри</h2>
          {(Object.entries(v.checklist) as [ChecklistGroup, Record<string, string>][]).map(([g, items]) => (
            <p key={g}>
              <span className="text-ink/70">{CHECKLIST[g].title}:</span> {Object.entries(items).map(([i, val]) => `${(CHECKLIST[g].items as Record<string, string>)[i]}${val ? ` (${val})` : ""}`).join(", ")}
            </p>
          ))}
        </div>
        <div>
          <h2 className="mb-2 font-semibold text-navy">Комплект</h2>
          {v.kit.map((k) => (
            <p key={k.item}>
              {k.label} — {k.qty}{k.note ? ` (${k.note})` : ""}
            </p>
          ))}
        </div>
        <div>
          <h2 className="mb-2 font-semibold text-navy">Доставка</h2>
          <p>{v.delivery.baseAddress || "адрес не указан"}</p>
          <p>
            {v.delivery.lat !== null ? `${v.delivery.lat.toFixed(4)}, ${v.delivery.lng?.toFixed(4)} · радиус ${v.delivery.radiusKm} км` : "без зоны доставки"}
            {v.delivery.selfPickup && " · самовывоз"}
          </p>
          <p>
            {v.delivery.tariff.freeKm} км бесплатно, далее {v.delivery.tariff.pricePerKm} ₽/км, ночью +{v.delivery.tariff.nightSurcharge} ₽
          </p>
          <p>{v.delivery.windows.map((w) => `${WD[w.weekday]} ${formatHHMM(w.from)}–${formatHHMM(w.to)}`).join(", ")}</p>
        </div>
      </section>

      {v.rules && (
        <section>
          <h2 className="mb-2 font-semibold text-navy">Правила</h2>
          <p className="whitespace-pre-line text-sm">{v.rules}</p>
        </section>
      )}

      {v.status === "moderation" && canModerate && <ModerationActions bathId={v.id} missing={v.missing.map((m) => m.message)} />}
    </div>
  );
}
