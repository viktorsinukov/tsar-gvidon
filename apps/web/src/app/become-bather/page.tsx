import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { currentSession } from "@/server/session";
import { BatherOnboardForm } from "./BatherOnboardForm";

export const metadata: Metadata = { title: "Стать банщиком", description: "Парьте гостей мобильных бань «Царь Гвидон»: заявки рядом с вами, своя цена, оплата через сервис." };
export const dynamic = "force-dynamic";

/** Анкета банщика: квалификацию платформа не проверяет — её подтверждают отзывы гостей. */
export default async function BecomeBather() {
  const s = await currentSession();
  if (!s) redirect("/login?next=/become-bather");
  if (s.roles.includes("bather")) redirect("/master");
  return (
    <main className="cab" style={{ display: "block", minHeight: "auto" }}>
      <div className="cmain" style={{ maxWidth: "760px", margin: "0 auto" }}>
        <h1 className="ch">Парьте гостей «Царь Гвидон»</h1>
        <p className="muted" style={{ margin: 0, fontSize: "15px", lineHeight: "22px" }}>
          Получайте заявки на банщика к заказам бань рядом с вами. Цену называете сами в каждой заявке. Оплата — только через сервис, раз в 14 дней, минус 10 % комиссии.
        </p>
        <BatherOnboardForm />
      </div>
    </main>
  );
}
