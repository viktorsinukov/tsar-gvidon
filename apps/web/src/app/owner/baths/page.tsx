/* eslint-disable @next/next/no-img-element -- превью из /api/media уже уменьшены сервером (w=320), next/image не нужен */
import type { Metadata } from "next";
import { prisma, type BathStatus } from "@gvidon/db";
import { BATH_TYPES } from "@gvidon/shared";
import { requireOwner } from "@/server/owner";
import { ratingOf } from "@/server/reviews";
import { rub } from "@/lib/format";
import { NewBath } from "./NewBath";

export const metadata: Metadata = { title: "Мои бани" };

const PILL: Record<BathStatus, { cls: string; text: string }> = {
  published: { cls: "pill ok", text: "Опубликована" },
  moderation: { cls: "pill wait", text: "На проверке · до 24 ч" },
  draft: { cls: "pill", text: "Черновик" },
  rejected: { cls: "pill bad", text: "Отклонена" },
  hidden: { cls: "pill", text: "Скрыта" },
};

const FILTERS = [
  { id: "all", label: "Все", has: (_: BathStatus) => true },
  { id: "published", label: "Опубликованы", has: (s: BathStatus) => s === "published" },
  { id: "moderation", label: "На проверке", has: (s: BathStatus) => s === "moderation" },
  { id: "hidden", label: "Скрыты", has: (s: BathStatus) => s === "hidden" || s === "draft" || s === "rejected" },
] as const;

const MONTH_GEN = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];
const DAY = 86_400_000;

function plural(n: number, one: string, few: string, many: string) {
  const m10 = n % 10;
  const m100 = n % 100;
  return m10 === 1 && m100 !== 11 ? one : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? few : many;
}

/** Прототип «5.1 Мои бани»: карточки бань со статусом, рейтингом, парениями, загрузкой месяца и допами. */
export default async function BathsPage({ searchParams }: { searchParams: Promise<{ f?: string; new?: string }> }) {
  const owner = await requireOwner();
  if (!owner) return null;
  const sp = await searchParams;
  const ownerId = owner.session.userId;
  const now = new Date();
  const msk = new Date(now.getTime() + 3 * 3_600_000);
  const monthStart = new Date(Date.UTC(msk.getUTCFullYear(), msk.getUTCMonth(), 1) - 3 * 3_600_000);
  const monthEnd = new Date(Date.UTC(msk.getUTCFullYear(), msk.getUTCMonth() + 1, 1) - 3 * 3_600_000);
  const monthDays = Math.round((monthEnd.getTime() - monthStart.getTime()) / DAY);

  const [baths, extras, brand] = await Promise.all([
    prisma.bath.findMany({
      where: { ownerId },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        title: true,
        type: true,
        status: true,
        moderationNote: true,
        priceDay1: true,
        sizeText: true,
        capacity: true,
        year: true,
        baseAddress: true,
        steamCount: true,
        media: { where: { kind: { in: ["bath_photo", "bath_video"] }, status: "ready" }, orderBy: [{ position: "asc" }, { createdAt: "asc" }], select: { id: true, kind: true } },
        blocks: { where: { startsAt: { lt: monthEnd }, endsAt: { gt: monthStart } }, select: { startsAt: true, endsAt: true } },
      },
    }),
    prisma.ownerExtra.count({ where: { ownerId, active: true } }),
    prisma.ownerBrandStock.count({ where: { ownerId, status: "placed" } }),
  ]);
  const ratings = await ratingOf(baths.map((b) => b.id));
  const filter = FILTERS.find((f) => f.id === sp.f) ?? FILTERS[0];
  const shown = baths.filter((b) => filter.has(b.status));
  const monthGen = MONTH_GEN[msk.getUTCMonth()] ?? "";

  return (
    <>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "12px" }}>
        <h1 className="ch">Мои бани</h1>
        <NewBath defaultOpen={sp.new === "1"} />
      </div>
      <nav style={{ display: "flex", flexWrap: "wrap", gap: "8px" }} aria-label="Фильтр бань">
        {FILTERS.map((f) => (
          <a key={f.id} href={f.id === "all" ? "/owner/baths" : `/owner/baths?f=${f.id}`} className={f.id === filter.id ? "pill navy" : "pill"} style={{ textDecoration: "none", color: f.id === filter.id ? "#f3e9d8" : "#15263b" }}>
            {f.label} · {baths.filter((b) => f.has(b.status)).length}
          </a>
        ))}
      </nav>
      {shown.length === 0 ? (
        <p className="muted" data-testid="baths-empty">
          {baths.length === 0 ? "Пока нет ни одной бани. Нажмите «+ Добавить баню» — четыре шага, и баня уйдёт на проверку." : "В этом списке пусто."}
        </p>
      ) : (
        <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: "18px" }} data-testid="baths-list">
          {shown.map((b) => {
            const r = ratings.get(b.id);
            const photo = b.media.find((m) => m.kind === "bath_photo");
            const hasVideo = b.media.some((m) => m.kind === "bath_video");
            const busyDays = new Set<number>();
            for (const x of b.blocks) {
              for (let t = Math.max(x.startsAt.getTime(), monthStart.getTime()); t < Math.min(x.endsAt.getTime(), monthEnd.getTime()); t += DAY) busyDays.add(Math.floor((t - monthStart.getTime()) / DAY));
            }
            const load = Math.round((busyDays.size / monthDays) * 100);
            const typeLabel = BATH_TYPES[b.type as keyof typeof BATH_TYPES] ?? "Баня";
            const facts = [b.sizeText ? `${typeLabel} ${b.sizeText}` : typeLabel, b.capacity ? `до ${b.capacity} ${plural(b.capacity, "человека", "человек", "человек")}` : null, b.year ? `${b.year} г.` : null, b.baseAddress ? `база ${b.baseAddress.split(",")[0]}` : null, b.priceDay1 ? `${rub(b.priceDay1)}/сутки` : null].filter(Boolean);
            const missing = [!hasVideo ? "видеоинструкция" : null, b.media.filter((m) => m.kind === "bath_photo").length < 3 ? "фото" : null].filter(Boolean);
            return (
              <li key={b.id} className="card" style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: "18px" }} data-testid="bath-row">
                {photo ? <img src={`/api/media/${photo.id}?w=320`} alt={b.title} style={{ width: "160px", height: "104px", flex: "none", objectFit: "cover", borderRadius: "10px" }} /> : <div className="ph" style={{ width: "160px", height: "104px", flex: "none" }}>{typeLabel.toUpperCase()}</div>}
                <div style={{ flex: "1 1 320px", display: "flex", flexDirection: "column", gap: "6px" }}>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "10px", alignItems: "center" }}>
                    <strong style={{ fontSize: "18px" }}>{b.title}</strong>
                    <span className={PILL[b.status].cls}>{PILL[b.status].text}</span>
                  </div>
                  <span className="muted" style={{ fontSize: "14px" }}>
                    {facts.join(" · ")}
                  </span>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "6px 18px", fontSize: "14px" }}>
                    <span>
                      <strong>{r ? `★ ${r.avg.toLocaleString("ru-RU", { maximumFractionDigits: 1 })}` : "—"}</strong> <span className="muted">{r ? `${r.count} ${plural(r.count, "отзыв", "отзыва", "отзывов")}` : "пока без отзывов"}</span>
                    </span>
                    <span>
                      <strong>{b.steamCount}</strong> <span className="muted">{plural(b.steamCount, "парение", "парения", "парений")} через нас</span>
                    </span>
                    <span>
                      <strong>{b.status === "published" ? `${load} %` : "—"}</strong> <span className="muted">{b.status === "published" ? `загрузка ${monthGen}` : ""}</span>
                    </span>
                    <span>
                      <strong>{extras}</strong>{" "}
                      <span className="muted">
                        {plural(extras, "доп", "допа", "допов")}
                        {brand ? ` + ${brand} ${plural(brand, "фирменный", "фирменных", "фирменных")}` : ""}
                      </span>
                    </span>
                    {missing.length > 0 && (
                      <span>
                        <strong>не заполнено:</strong> <span className="muted">{missing.join(", ")}</span>
                      </span>
                    )}
                  </div>
                  {b.status === "rejected" && b.moderationNote && (
                    <p style={{ margin: 0, padding: "8px 12px", borderRadius: "10px", background: "#fbebeb", color: "#8a2c2c", fontSize: "14px" }}>Причина: {b.moderationNote}</p>
                  )}
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                  <a className="pbtn line" href={`/owner/baths/${b.id}`} aria-label={`Редактировать: ${b.title}`}>
                    Редактировать
                  </a>
                  <a className="pbtn line" href={`/owner/calendar?bath=${b.id}`}>
                    Календарь
                  </a>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <div className="card" style={{ background: "#fbf3e0", border: "1.5px solid #c9962f", flexDirection: "row", alignItems: "center", gap: "14px" }}>
        <span style={{ fontSize: "22px" }}>✓</span>
        <span style={{ fontSize: "14px", lineHeight: "20px" }}>
          <strong>Проверка новой бани:</strong> сверяем фото, документы и год производства, ищем дубли на других площадках. Пока баня на проверке, клиенты её не видят.
        </span>
      </div>
    </>
  );
}
