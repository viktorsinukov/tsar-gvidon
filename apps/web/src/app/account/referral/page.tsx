import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ReferralScreen } from "@/components/referral/ReferralScreen";
import { currentSession } from "@/server/session";

export const metadata: Metadata = { title: "Пригласи друга" };
export const dynamic = "force-dynamic";

/** Прототип «7.6 Пригласи друга»: вам — 1 000 ₽ бонусами после первого заказа друга (с 11.12.2026 приглашённому бонуса нет). */
export default async function AccountReferral() {
  const s = await currentSession();
  if (!s) redirect("/login?next=/account/referral");
  return (
    <>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "12px" }}>
        <h1 className="ch">Пригласи друга</h1>
        <span style={{ fontSize: "14px", color: "#5a4a3c" }}>Вам — 1 000 ₽ бонусами после первого заказа друга</span>
      </div>
      <ReferralScreen userId={s.userId} role="client" />
    </>
  );
}
