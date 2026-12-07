import type { Metadata } from "next";
import Link from "next/link";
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
      <Link href="/driver/referral/print" className="btn mb-6 inline-flex items-center rounded-full border border-navy/30 px-5 text-navy" data-testid="qr-print-link">
        Табличка, визитки, наклейка и сторис с QR
      </Link>
      <ReferralScreen userId={d.session.userId} role="driver" />
    </>
  );
}
