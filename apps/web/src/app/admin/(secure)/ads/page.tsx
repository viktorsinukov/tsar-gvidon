import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { DEFAULT_SETTINGS, formatRub } from "@gvidon/shared";
import { listCampaigns } from "@/server/ads";
import { requirePermission } from "@/server/staff";
import { AdsClient } from "./AdsClient";

export const metadata: Metadata = { title: "Рекламные ссылки" };

const fmt = new Intl.DateTimeFormat("ru-RU", { timeZone: "Europe/Moscow", day: "numeric", month: "long", year: "numeric" });

/** Рекламные ссылки: клиент, зарегистрировавшийся по ссылке и никем не приглашённый, получает 1 000 ₽. */
export default async function AdsPage() {
  const staff = await requirePermission(await headers(), "ads.view");
  if (!staff) notFound();
  const canEdit = Boolean(await requirePermission(await headers(), "ads.edit"));
  const rows = await listCampaigns();
  const origin = process.env.APP_ORIGIN ?? "";
  return (
    <>
      <h1 className="font-display mb-2 text-3xl text-navy">Рекламные ссылки</h1>
      <p className="mb-6 max-w-3xl text-sm text-ink/70">
        Ставьте ссылку в рекламу (Яндекс Директ, блогеры, листовки). Клиент, который зарегистрируется по ней, получит {formatRub(DEFAULT_SETTINGS.ads.welcomeBonus)} на бонусный счёт — если его
        никто не пригласил: тогда {formatRub(DEFAULT_SETTINGS.referral.inviterReward)} получит только пригласивший. Выключенная ссылка ведёт на главную без бонуса.
      </p>
      <AdsClient
        canEdit={canEdit}
        rows={rows.map((r) => ({
          id: r.id,
          title: r.title,
          url: `${origin}/a/${r.code}`,
          active: r.active,
          created: fmt.format(r.createdAt),
          registered: r.registered,
          bonus: formatRub(r.bonus),
        }))}
      />
    </>
  );
}
