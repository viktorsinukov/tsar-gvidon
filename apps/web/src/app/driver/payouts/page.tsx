import type { Metadata } from "next";
import { PayoutsView, type PayoutParams } from "@/components/money/PayoutsView";
import { requireDriver } from "@/server/drivers";

export const metadata: Metadata = { title: "Выплаты" };

export default async function DriverPayouts({ searchParams }: { searchParams: Promise<PayoutParams> }) {
  const d = await requireDriver();
  if (!d) return null;
  return <PayoutsView role="driver" userId={d.session.userId} sp={await searchParams} lead="Выплаты — раз в 14 дней за рейсы завершённых заказов, за вычетом 10 %." />;
}
