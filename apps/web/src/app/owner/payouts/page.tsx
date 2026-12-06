import type { Metadata } from "next";
import { PayoutsView, type PayoutParams } from "@/components/money/PayoutsView";
import { requireOwner } from "@/server/owner";

export const metadata: Metadata = { title: "Выплаты" };

export default async function OwnerPayouts({ searchParams }: { searchParams: Promise<PayoutParams> }) {
  const owner = await requireOwner();
  if (!owner) return null;
  return <PayoutsView userId={owner.session.userId} sp={await searchParams} lead="Выплаты — раз в 14 дней по завершённым заказам." />;
}
