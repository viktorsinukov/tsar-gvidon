import type { Metadata } from "next";
import { headers } from "next/headers";
import { prisma } from "@gvidon/db";
import { requireOwner } from "@/server/owner";
import { CalendarClient } from "./CalendarClient";
import { IcalPanel } from "@/components/owner/IcalPanel";
import { exportUrl } from "@/server/ical";
import { env } from "@/server/env";
import { telegramEnabled } from "@/server/telegram";

export const metadata: Metadata = { title: "Календарь" };

function ago(d: Date): string {
  const m = Math.max(1, Math.round((Date.now() - d.getTime()) / 60_000));
  if (m < 60) return `${m} мин назад`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h} ч назад` : `${Math.round(h / 24)} дн назад`;
}

/** Прототип «5.2 Календарь»: месяц по всем баням, синхронизация (Авито, Телеграм, iCal) и правило о штрафе. */
export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ bath?: string }> }) {
  const owner = await requireOwner();
  if (!owner) return null;
  const sp = await searchParams;
  const [baths, tg] = await Promise.all([
    prisma.bath.findMany({
      where: { ownerId: owner.session.userId, status: { not: "hidden" } },
      orderBy: { createdAt: "asc" },
      select: { id: true, title: true, icalImportUrl: true, icalSyncedAt: true, icalSyncNote: true },
    }),
    prisma.telegramChat.count({ where: { userId: owner.session.userId } }),
  ]);
  const h = await headers();
  const origin = env().APP_ORIGIN ?? `https://${h.get("host") ?? "localhost"}`;
  const synced = baths.filter((b) => b.icalImportUrl);
  const last = synced.map((b) => b.icalSyncedAt).filter((d): d is Date => !!d).sort((a, b) => b.getTime() - a.getTime())[0];
  const pillOk = { padding: "3px 9px", borderRadius: "999px", background: "#e5f4e4", color: "#2f5a3a", font: "700 12px var(--font-manrope)", whiteSpace: "nowrap" } as const;
  return (
    <>
      {baths.length === 0 ? (
        <>
          <h1 className="ch">Календарь</h1>
          <p className="muted">Сначала добавьте баню.</p>
        </>
      ) : (
        <CalendarClient baths={baths.map((b) => ({ id: b.id, title: b.title }))} initialBath={sp.bath} />
      )}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(340px, 100%), 1fr))", gap: "16px" }}>
        <section className="card" aria-label="Синхронизация" data-testid="calendar-sync">
          <h2>Синхронизация</h2>
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: "8px", fontSize: "14px" }}>
            <span>Авито — календарь объявления</span>
            {synced.length ? <span style={pillOk}>подключено{last ? ` · ${ago(last)}` : ""}</span> : <a href="#ical" style={{ fontWeight: 700 }}>Подключить</a>}
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: "8px", fontSize: "14px" }}>
            <span>Телеграм-бот: «занято» одной командой</span>
            {tg ? <span style={pillOk}>подключён</span> : telegramEnabled() ? <a href="/owner#telegram" style={{ fontWeight: 700 }}>Подключить</a> : <span className="muted">скоро</span>}
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: "8px", fontSize: "14px" }}>
            <span>Google / Яндекс календарь (iCal)</span>
            <a href="#ical" style={{ fontWeight: 700 }}>
              Подключить
            </a>
          </div>
        </section>
        <section className="card" style={{ background: "#fbebeb" }} aria-label="Важно">
          <h2>Важно</h2>
          <p style={{ margin: 0, fontSize: "14px", lineHeight: "20px" }}>Если баня занята вне платформы, а вы не отметили это и клиент оплатил — штраф 15 % от суммы заказа, удерживается из ближайшей выплаты. Мы подберём клиенту замену.</p>
        </section>
      </div>
      {baths.length > 0 && (
        <div id="ical">
          <IcalPanel baths={baths.map((b) => ({ id: b.id, title: b.title, exportUrl: exportUrl(b.id, origin), importUrl: b.icalImportUrl, syncedAt: b.icalSyncedAt?.toISOString() ?? null, note: b.icalSyncNote }))} />
        </div>
      )}
    </>
  );
}
