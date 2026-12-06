import type { Metadata } from "next";
import Link from "next/link";
import { ReferralScreen } from "@/components/referral/ReferralScreen";
import { requireOwner } from "@/server/owner";

export const metadata: Metadata = { title: "Пригласить гостей" };

export default async function OwnerReferral() {
  const owner = await requireOwner();
  if (!owner) return null;
  return (
    <>
      <h1 className="font-display mb-2 text-3xl text-navy">Пригласить гостей</h1>
      <p className="mb-6 text-ink/70">Повесьте QR в бане, отправьте ссылку гостям после аренды — за каждого нового клиента с завершённым заказом 1 000 ₽ к выплате.</p>
      <Link href="/owner/referral/print" className="btn mb-6 inline-flex items-center rounded-full border border-navy/30 px-5 text-navy" data-testid="qr-print-link">
        Табличка, визитки, наклейка и сторис с QR
      </Link>
      <ReferralScreen userId={owner.session.userId} partner />
    </>
  );
}
