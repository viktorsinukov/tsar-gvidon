import type { Metadata } from "next";
import { ReferralScreen } from "@/components/referral/ReferralScreen";
import { requireDriver } from "@/server/drivers";

export const metadata: Metadata = { title: "Пригласи клиента" };

/** Прототип «8.9 Рефералы водителя»: 1 000 ₽ за каждого нового клиента с завершённым заказом. */
export default async function DriverReferral() {
  const d = await requireDriver();
  if (!d) return null;
  return (
    <>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "12px" }}>
        <h1 className="ch">Пригласи клиента</h1>
        <span style={{ fontSize: "14px", color: "#5a4a3c" }}>Делитесь ссылкой с теми, кому возите бани, — 1 000 ₽ за каждого нового клиента с завершённым заказом</span>
      </div>
      <ReferralScreen userId={d.session.userId} role="driver" printHref="/driver/referral/print" />
    </>
  );
}
