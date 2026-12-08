import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { currentSession } from "@/server/session";
import { OnboardForm } from "./OnboardForm";

export const metadata: Metadata = { title: "Стать владельцем", description: "Сдавайте мобильную баню или чан через «Царь Гвидон»: заказы с оплатой, залог у сервиса, комиссия 10 % только с оплаченных заказов." };
export const dynamic = "force-dynamic";

export default async function BecomeOwnerPage() {
  const s = await currentSession();
  if (!s) redirect("/login?next=/become-owner");
  if (s.roles.includes("owner")) redirect("/owner");
  return (
    <main className="mx-auto max-w-lg px-6 py-12">
      <h1 className="font-display mb-2 text-3xl text-navy">Сдавайте баню через «Царь Гвидон»</h1>
      <p className="mb-8 text-ink/70">
        Укажите правовой статус и ИНН — модератор проверит данные вместе с первой баней. Комиссия на тарифе «Старт» — 15 % с заказа, без абонплаты.
      </p>
      <OnboardForm />
    </main>
  );
}
