import type { Metadata } from "next";
import { ReferralScreen } from "@/components/referral/ReferralScreen";
import { requireBather } from "@/server/bathers";

export const metadata: Metadata = { title: "Рефералы банщика" };

/** Рефералы банщика: 1 000 ₽ к выплатам за каждого нового клиента с первым заказом. */
export default async function MasterReferral() {
  const b = await requireBather();
  if (!b) return null;
  return (
    <>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "12px" }}>
        <h1 className="ch">Реферальная ссылка</h1>
        <span style={{ fontSize: "14px", color: "#5a4a3c" }}>1 000 ₽ за каждого нового клиента с первым заказом</span>
      </div>
      <ReferralScreen userId={b.session.userId} role="bather" />
    </>
  );
}
