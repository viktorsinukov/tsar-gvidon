import type { Metadata } from "next";
import { HeroSearch } from "@/components/search/HeroSearch";
import { RequestForm } from "@/components/RequestForm";

export const metadata: Metadata = {
  title: "Баня на корпоратив с доставкой — несколько бань и чанов одним заказом",
  description: "Корпоративное и коллективное парение: выберите галочками несколько мобильных бань и чанов на одну дату и адрес, оплатите одним заказом. Привезут на базу отдыха или площадку.",
  alternates: { canonical: "/korporativy" },
};

const STEPS = [
  { t: "Адрес и даты мероприятия", d: "Укажите базу отдыха, участок или площадку и время — как в обычном заказе. Покажем все бани и чаны, которые свободны и доедут до вас, с итоговой ценой и доставкой." },
  { t: "Отметьте галочками несколько", d: "В выдаче у каждой бани и каждого чана есть галочка «Выбрать». Соберите комплект под число гостей: например, две бочки и чан. До 10 позиций, у разных владельцев." },
  { t: "Одно оформление и одна оплата", d: "Нажмите «Оформить одним заказом»: всё выбранное — в одной корзине, допы и банщик — как обычно. Платите один раз, залог замораживается по каждой бане отдельно." },
  { t: "Владельцы подтверждают свои бани", d: "Каждый владелец подтверждает свою баню, привозит к назначенному времени и забирает после. Если кто-то откажет — вернём деньги за эту баню и предложим похожую." },
];

/** «Корпоративы»: зачем раздел, как заказать коллективное парение и тот же поиск — с выбором нескольких бань и чанов галочками. */
export default function CorporatePage() {
  return (
    <main style={{ fontFamily: "var(--font-manrope), sans-serif", color: "#15263b", background: "#ffffff" }}>
      <section style={{ background: "#15263b", color: "#f3e9d8" }}>
        <div style={{ maxWidth: "1240px", margin: "0 auto", padding: "40px 24px 8px", display: "flex", flexDirection: "column", gap: "14px" }}>
          <span style={{ fontSize: "12px", fontWeight: 800, letterSpacing: ".14em", color: "#f0c46a" }}>КОРПОРАТИВЫ И КОЛЛЕКТИВНОЕ ПАРЕНИЕ</span>
          <h1 style={{ margin: 0, fontFamily: "var(--font-monomakh), serif", fontWeight: 400, fontSize: "clamp(36px, 6vw, 56px)", lineHeight: 1.05 }}>Несколько бань и чанов — одним заказом</h1>
          <p style={{ margin: 0, maxWidth: "760px", fontSize: "18px", lineHeight: "28px", color: "#e8dcc6" }}>
            Для команды, дня рождения, свадьбы или выезда на турбазу: когда одной бани мало. Заказ устроен как обычный, только в выдаче можно отметить галочками сразу несколько бань и чанов — и оформить их вместе.
          </p>
        </div>
        <div style={{ background: "#ffffff", color: "#15263b", paddingBottom: "24px", borderRadius: "20px 20px 0 0", marginTop: "16px" }} id="poisk">
          <HeroSearch corp />
        </div>
      </section>

      <section style={{ maxWidth: "1240px", margin: "0 auto", padding: "40px 24px 0" }} aria-labelledby="how">
        <h2 id="how" style={{ margin: "0 0 20px", fontSize: "28px", lineHeight: "34px", fontWeight: 800 }}>
          Как заказать коллективное парение
        </h2>
        <ol style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(250px, 100%), 1fr))", gap: "20px" }} data-testid="corp-steps">
          {STEPS.map((s, i) => (
            <li key={s.t} style={{ display: "flex", flexDirection: "column", gap: "8px", padding: "22px", borderRadius: "16px", background: "#f4f5f7" }}>
              <span style={{ fontSize: "32px", fontWeight: 800, color: "#9a5b34" }}>{i + 1}</span>
              <strong style={{ fontSize: "18px" }}>{s.t}</strong>
              <span style={{ fontSize: "15px", lineHeight: "22px", color: "#5a4a3c" }}>{s.d}</span>
            </li>
          ))}
        </ol>
      </section>

      <section style={{ maxWidth: "1240px", margin: "0 auto", padding: "40px 24px 0" }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(300px, 100%), 1fr))", gap: "20px", padding: "28px", borderRadius: "20px", background: "#15263b", color: "#f3e9d8" }}>
          {[
            ["Для чего этот раздел", "Обычный поиск оформляет одну баню. Здесь — комплект на мероприятие: несколько бань и чанов разных владельцев на один адрес и одно время."],
            ["Сколько бань брать", "Ориентир — одна баня-бочка на 4–6 гостей одновременно в парилке и чан на 6–8 человек. Вместимость указана на карточке каждой бани."],
            ["Документы для компании", "Нужен счёт на юрлицо или закрывающие документы — напишите в комментарии к заказу или оставьте заявку ниже, менеджер оформит."],
          ].map(([t, d]) => (
            <div key={t} style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
              <strong style={{ fontSize: "17px", color: "#f0c46a" }}>{t}</strong>
              <span style={{ fontSize: "15px", lineHeight: "23px", color: "#e8dcc6" }}>{d}</span>
            </div>
          ))}
        </div>
      </section>

      <section style={{ maxWidth: "1240px", margin: "0 auto", padding: "40px 24px 64px", display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(340px, 100%), 1fr))", gap: "32px", alignItems: "start" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
          <h2 style={{ margin: 0, fontSize: "24px", fontWeight: 800 }}>Не хотите выбирать сами?</h2>
          <p style={{ margin: 0, fontSize: "16px", lineHeight: "25px", color: "#5a4a3c" }}>Оставьте заявку — менеджер подберёт бани и чаны под число гостей, согласует время с владельцами и пришлёт готовый заказ на оплату.</p>
        </div>
        <div>
          <RequestForm kind="corporate" />
        </div>
      </section>
    </main>
  );
}
