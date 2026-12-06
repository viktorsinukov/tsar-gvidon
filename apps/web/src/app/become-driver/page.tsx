import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { currentSession } from "@/server/session";
import { DriverOnboardForm } from "./DriverOnboardForm";

export const metadata: Metadata = { title: "Стать водителем" };
export const dynamic = "force-dynamic";

export default async function BecomeDriverPage() {
  const s = await currentSession();
  if (!s) redirect("/login?next=/become-driver");
  if (s.roles.includes("driver")) redirect("/driver");
  return (
    <main className="mx-auto max-w-lg px-6 py-12">
      <h1 className="font-display mb-2 text-3xl text-navy">Возите бани с «Царь Гвидон»</h1>
      <p className="mb-8 text-ink/70">
        Берите доставки и заборы мобильных бань рядом с вами. Комиссия платформы — 10 % с рейса, выплаты раз в 14 дней. Нужны права, машина с фаркопом и статус самозанятого или ИП.
      </p>
      <DriverOnboardForm />
    </main>
  );
}
