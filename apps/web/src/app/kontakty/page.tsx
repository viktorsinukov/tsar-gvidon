import type { Metadata } from "next";
import { PublicHeader } from "@/components/PublicHeader";

export const metadata: Metadata = { title: "Контакты", description: "Поддержка «Царь Гвидон»: помощь с заказом, доставкой, залогом и возвратом. Чат в личном кабинете и телефон поддержки.", alternates: { canonical: "/kontakty" } };

/** Контакты поддержки. Реквизиты оператора появятся после регистрации общества. */
export default function ContactsPage() {
  return (
    <>
      <PublicHeader />
      <main style={{ maxWidth: "1240px", margin: "0 auto", padding: "48px 24px 64px", color: "#15263b" }}>
        <h1 style={{ margin: "0 0 16px", fontFamily: "var(--font-monomakh), serif", fontWeight: 400, fontSize: "44px", lineHeight: "48px" }}>Контакты</h1>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: "24px" }}>
          <section style={{ padding: "24px", borderRadius: "16px", background: "#f4f5f7" }}>
            <h2 style={{ margin: "0 0 8px", fontSize: "20px", fontWeight: 700 }}>По заказу</h2>
            <p style={{ margin: 0, color: "#5a4a3c", lineHeight: "24px" }}>Пишите в чат заказа — там владелец, водитель и поддержка видят всю историю. Поддержка отвечает с 9:00 до 23:00 по Москве.</p>
          </section>
          <section style={{ padding: "24px", borderRadius: "16px", background: "#f4f5f7" }}>
            <h2 style={{ margin: "0 0 8px", fontSize: "20px", fontWeight: 700 }}>Сертификаты и корпоративы</h2>
            <p style={{ margin: 0, color: "#5a4a3c", lineHeight: "24px" }}>
              Оставьте заявку на странице <a href="/korporativy">корпоративов</a> — менеджер перезвонит.
            </p>
          </section>
          <section style={{ padding: "24px", borderRadius: "16px", background: "#f4f5f7" }}>
            <h2 style={{ margin: "0 0 8px", fontSize: "20px", fontWeight: 700 }}>Оператор</h2>
            <p style={{ margin: 0, color: "#5a4a3c", lineHeight: "24px" }}>ООО «Царь Гвидон». Реквизиты будут опубликованы после регистрации общества.</p>
          </section>
        </div>
      </main>
    </>
  );
}
