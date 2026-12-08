import type { Metadata } from "next";
import { PayoutsView, type PayoutParams } from "@/components/money/PayoutsView";
import { requireOwner } from "@/server/owner";

export const metadata: Metadata = { title: "Выплаты" };

export default async function OwnerPayouts({ searchParams }: { searchParams: Promise<PayoutParams> }) {
  const owner = await requireOwner();
  if (!owner) return null;
  return <PayoutsView role="owner" userId={owner.session.userId} sp={await searchParams} lead="Выплата раз в 14 дней за завершённые заказы (баня принята, акт подписан). Комиссия — с аренды и допов. Удержания из залога клиента приходят вам полностью." />;
}
