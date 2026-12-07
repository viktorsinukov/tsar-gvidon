import type { Metadata } from "next";
import { ReferralScreen } from "@/components/referral/ReferralScreen";
import { requireOwner } from "@/server/owner";

export const metadata: Metadata = { title: "Реферальная ссылка" };

/** Прототип «5.10 Рефералы»: 1 000 ₽ за каждого нового клиента с первым заказом. */
export default async function OwnerReferral() {
  const owner = await requireOwner();
  if (!owner) return null;
  return (
    <>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "12px" }}>
        <h1 className="ch">Реферальная ссылка</h1>
        <span style={{ fontSize: "14px", color: "#5a4a3c" }}>1 000 ₽ за каждого нового клиента с первым заказом</span>
      </div>
      <ReferralScreen userId={owner.session.userId} role="owner" printHref="/owner/referral/print" />
    </>
  );
}
