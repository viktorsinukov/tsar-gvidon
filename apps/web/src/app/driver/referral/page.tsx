import type { Metadata } from "next";
import { ReferralScreen } from "@/components/referral/ReferralScreen";
import { requireDriver } from "@/server/drivers";

export const metadata: Metadata = { title: "Пригласить" };

export default async function DriverReferral() {
  const d = await requireDriver();
  if (!d) return null;
  return (
    <>
      <h1 className="font-display mb-2 text-3xl text-navy">Пригласить клиентов</h1>
      <p className="mb-6 text-ink/70">Делитесь ссылкой с теми, кому возите бани и с друзьями — за каждого нового клиента с завершённым заказом 1 000 ₽ к выплате.</p>
      <ReferralScreen userId={d.session.userId} partner />
    </>
  );
}
