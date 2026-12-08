import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { currentSession } from "@/server/session";
import { DriverOnboardForm } from "./DriverOnboardForm";

export const metadata: Metadata = { title: "Стать водителем", description: "Доставка и забор мобильных бань рядом с вами: права BE, машина с фаркопом, выплаты раз в 14 дней." };
export const dynamic = "force-dynamic";

export default async function BecomeDriverPage() {
  const s = await currentSession();
  if (!s) redirect("/login?next=/become-driver");
  if (s.roles.includes("driver")) redirect("/driver");
  return (
    <main className="cab" style={{ display: "block", minHeight: "auto" }}>
      <div className="cmain" style={{ maxWidth: "760px", margin: "0 auto" }}>
        <span className="pill navy" style={{ width: "fit-content" }}>
          Шаг 1 из 3 · данные · документы · транспорт
        </span>
        <h1 className="ch">Стать водителем</h1>
        <p className="muted" style={{ margin: 0, fontSize: "15px", lineHeight: "22px" }}>
          Берите доставки и заборы мобильных бань рядом с вами. Комиссия платформы — 10 % с рейса, выплаты раз в 14 дней. Нужны права категории BE, машина с фаркопом и статус самозанятого или ИП. После анкеты загрузите права, селфи с правами и справку, затем добавьте машину и прицеп — проверка до 24 часов.
        </p>
        <section className="card">
          <DriverOnboardForm />
        </section>
        <p className="card" style={{ fontSize: "14px", margin: 0 }}>
          <b>Правило:</b> взяли заказ и не приехали — штраф из выплат, после 2 срывов — блокировка. <a href="/legal/rules-driver">Правила для водителей</a>
        </p>
      </div>
    </main>
  );
}
