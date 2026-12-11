/* eslint-disable @next/next/no-img-element -- QR сгенерирован на сервере как data: SVG */
import QRCode from "qrcode";
import { prisma } from "@gvidon/db";
import { maskPhone, shareLinks } from "@gvidon/shared";
import { referralStats } from "@/server/referral";
import { dayMon, rub } from "@/lib/format";
import { CopyButton } from "./CopyButton";

export type ReferralRole = "owner" | "client" | "driver" | "bather";

const TIPS: Record<ReferralRole, { icon: string; title: string; text: string }[]> = {
  owner: [
    { icon: "🪧", title: "QR-табличка в предбаннике", text: "Гости видят её весь вечер. Текст: «Понравилось? Закажите эту баню снова через «Царь Гвидон» — по QR»." },
    { icon: "🧺", title: "Вкладыш в комплект", text: "Карточка с QR в стопке полотенец и халатов — её достают все гости, а не только заказчик." },
    { icon: "📦", title: "Фраза при доставке и заборе", text: "«В следующий раз закажите через «Царь Гвидон» — по этому коду сразу найдёте нашу баню»." },
    { icon: "📸", title: "Сторис и отзывы", text: "Шаблон сторис с вашим QR: фото бани в сборке + ссылка. Выкладывайте после каждой удачной аренды." },
  ],
  driver: [
    { icon: "🚚", title: "Наклейка на прицеп", text: "QR на борту прицепа видят соседи клиента, пока вы ставите баню." },
    { icon: "🗣", title: "Фраза при выгрузке", text: "«Понравится — закажите через «Царь Гвидон»: бани с доставкой, оплата онлайн, всё по договору»." },
    { icon: "🪪", title: "Визитка водителя", text: "Оставьте визитку с QR вместе с актом выдачи." },
    { icon: "📸", title: "Сторис", text: "Короткое видео установки бани с вашей ссылкой." },
  ],
  bather: [
    { icon: "🌿", title: "После парения", text: "Гости довольны — самое время предложить в следующий раз заказать баню и вас через ваш код." },
    { icon: "🪪", title: "Визитка мастера", text: "QR на визитке: гость запишется к вам снова и закажет баню." },
    { icon: "📸", title: "Сторис", text: "Фото веников и пара с вашей ссылкой." },
    { icon: "💬", title: "Чат после заказа", text: "Поблагодарите за отзыв и напомните про код — без навязчивости." },
  ],
  client: [
    { icon: "💬", title: "Отправьте ссылку друзьям", text: "Telegram, WhatsApp, ВКонтакте — одной кнопкой ниже ссылки." },
    { icon: "🧖", title: "Позовите компанию в баню", text: "Понравилось гостям — пусть закажут свою баню по вашей ссылке." },
    { icon: "📸", title: "Поделитесь фото", text: "Фото бани и ссылка в сторис — лучший повод попробовать." },
    { icon: "🎁", title: "Подарите сертификат", text: "Подарочный сертификат на баню — в разделе «Сертификаты»." },
  ],
};

/**
 * «Реферальная ссылка» (прототипы 5.10 владелец, 7.6 клиент, водитель и банщик): ссылка и QR, «Поделиться»,
 * воронка, приглашённые, правила и обучение. Партнёрам 1 000 ₽ — к выплатам, клиентам — бонусами.
 */
export async function ReferralScreen({ userId, role, printHref }: { userId: string; role: ReferralRole; printHref?: string }) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { referralCode: true } });
  const url = `${process.env.APP_ORIGIN ?? "http://localhost:3000"}/r/${user.referralCode}`;
  const svg = await QRCode.toString(url, { type: "svg", margin: 1, color: { dark: "#15263b", light: "#ffffff" } });
  const qr = `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
  const share = shareLinks(url);
  const s = await referralStats(userId);
  const partner = role !== "client";
  const conv = s.visits ? Math.round((s.registered / s.visits) * 100) : 0;
  const shareBtn = { display: "inline-flex", alignItems: "center", minHeight: "30px", padding: "0 10px", borderRadius: "999px", background: "#2b4468", color: "#f3e9d8", font: "700 14px var(--font-manrope)", textDecoration: "none" } as const;

  return (
    <>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(420px, 100%), 1fr))", gap: "16px" }}>
        <section style={{ display: "flex", flexDirection: "column", gap: "14px", padding: "20px", borderRadius: "12px", background: "#15263b", color: "#f3e9d8" }} aria-label="Ваша ссылка">
          <span className="tag" style={{ color: "#c9962f" }}>
            ВАША ССЫЛКА
          </span>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
            <code style={{ flex: "1 1 240px", minWidth: 0, display: "flex", alignItems: "center", minHeight: "48px", padding: "0 16px", borderRadius: "12px", background: "#ffffff", color: "#15263b", font: "800 16px var(--font-manrope)", overflowWrap: "anywhere" }} data-testid="referral-link">
              {url}
            </code>
            <CopyButton text={url} />
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
            <a href={share.telegram} target="_blank" rel="noopener noreferrer" style={shareBtn}>
              Telegram
            </a>
            <a href={share.whatsapp} target="_blank" rel="noopener noreferrer" style={shareBtn}>
              WhatsApp
            </a>
            <a href={share.vk} target="_blank" rel="noopener noreferrer" style={shareBtn}>
              ВКонтакте
            </a>
            <a href={share.sms} style={shareBtn}>
              SMS
            </a>
            <span style={shareBtn}>Промокод {user.referralCode}</span>
          </div>
          <p style={{ margin: 0, fontSize: "16px", lineHeight: "22px" }}>
            Делитесь {role === "owner" ? "с вашими гостями, соседями и подписчиками" : role === "client" ? "с друзьями" : "с клиентами и знакомыми"}. За каждого клиента, который <b>зарегистрируется по ссылке и сделает первый заказ</b>, получите <b style={{ color: "#c9962f" }}>1 000 ₽</b>{" "}
            {partner ? "к выплатам — сумма заказа не важна." : "бонусами — ими можно оплатить аренду бань, чанов и допы."}
          </p>
        </section>
        <section className="card" aria-label="QR-код">
          <div style={{ display: "flex", flexWrap: "wrap", gap: "16px", alignItems: "center" }}>
            <img src={qr} alt="QR-код реферальной ссылки" style={{ width: "120px", height: "120px", borderRadius: "12px", background: "#ffffff", padding: "6px" }} data-testid="referral-qr" />
            <div style={{ flex: "1 1 200px", display: "flex", flexDirection: "column", gap: "4px" }}>
              <strong style={{ fontSize: "18px" }}>{role === "owner" ? "QR-наклейка на баню" : role === "driver" ? "QR-наклейка на прицеп" : "QR для друзей"}</strong>
              <span style={{ fontSize: "14px", color: "#5a4a3c", lineHeight: "18px" }}>{role === "owner" ? "Клеится у двери: гость сканирует — и в следующий раз заказывает уже через вас." : "Покажите QR с телефона — друг отсканирует и закажет баню по вашей ссылке."}</span>
              {printHref && (
                <a href={printHref} style={{ fontWeight: 800, fontSize: "14px" }} data-testid="qr-print-link">
                  Скачать макет: табличка, визитки, наклейка, сторис
                </a>
              )}
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "10px", padding: "12px", borderRadius: "12px", background: "#ffffff", fontSize: "14px" }}>
            <span style={{ fontSize: "20px" }}>🎁</span>
            <span>Бонус получаете вы — после первого завершённого заказа друга. Сумма заказа не важна.</span>
          </div>
        </section>
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: "16px" }} data-testid="referral-funnel">
        <div className="kpi">
          <span>ПЕРЕШЛИ ПО ССЫЛКЕ</span>
          <strong>{s.visits}</strong>
          <small>за всё время</small>
        </div>
        <div className="kpi">
          <span>ЗАРЕГИСТРИРОВАЛИСЬ</span>
          <strong>{s.registered}</strong>
          <small>{conv} % от переходов</small>
        </div>
        <div className="kpi" style={{ background: "#e5f4e4" }}>
          <span>СДЕЛАЛИ ПЕРВЫЙ ЗАКАЗ</span>
          <strong>{s.ordered}</strong>
          <small>ещё {s.inProgress} в процессе</small>
        </div>
        <div className="kpi" style={{ background: "#fbf3e0", border: "1.5px solid #c9962f" }}>
          <span>ЗАРАБОТАНО</span>
          <strong>{rub(s.earned)}</strong>
          <small>
            +{rub(s.pending)} ждут{partner ? " · можно вывести" : " · бонусами"}
          </small>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(420px, 100%), 1fr))", gap: "16px", alignItems: "start" }}>
        <section className="card" style={{ padding: "8px 16px" }} aria-label="Приглашённые">
          {s.invited.length === 0 ? (
            <p className="muted" style={{ margin: "12px 0" }}>
              Пока никто не зарегистрировался по вашей ссылке.
            </p>
          ) : (
            <div style={{ overflowX: "auto" }}>
              <table className="t" data-testid="referral-table">
                <thead>
                  <tr>
                    <th>Клиент</th>
                    <th>Регистрация</th>
                    <th>Первый заказ</th>
                    <th style={{ textAlign: "right" }}>Вам</th>
                  </tr>
                </thead>
                <tbody>
                  {s.invited.map((u, i) => (
                    <tr key={i}>
                      <td>
                        {u.name ? `${u.name.split(/\s+/)[0]} · ` : ""}
                        {maskPhone(u.phone)}
                      </td>
                      <td>{dayMon(new Date(u.at))}</td>
                      <td>
                        <span className={u.state === "done" ? "pill ok" : u.state === "open" ? "pill wait" : u.state === "cancelled" ? "pill bad" : "pill"}>
                          {u.state === "done" ? `завершён ${u.orderAt ? dayMon(new Date(u.orderAt)) : ""}${u.orderTotal ? ` · ${rub(u.orderTotal)}` : ""}` : u.state === "open" ? `оформлен на ${u.orderAt ? dayMon(new Date(u.orderAt)) : ""}` : u.state === "cancelled" ? "отменён — не засчитан" : "ещё не заказывал"}
                        </span>
                      </td>
                      <td className="n" style={{ fontWeight: 800 }}>
                        {u.state === "done" ? "+1 000 ₽" : u.state === "open" ? "ждёт" : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <section className="card" aria-label="Правила">
          <h2>Правила</h2>
          <ul style={{ margin: 0, paddingLeft: "18px", display: "flex", flexDirection: "column", gap: "8px", fontSize: "14px", lineHeight: "19px" }}>
            <li>
              Начисляем 1 000 ₽ после того, как первый заказ клиента <b>завершён</b> (баня сдана) — на любую сумму.
            </li>
            <li>{partner ? <>Деньги — <b>ваш заработок</b>: приходят в «Выплаты» вместе с доходом, их можно вывести на карту или счёт.</> : <>Бонусы приходят на баланс в профиле — ими можно оплатить до 100 % заказа.</>}</li>
            <li>Клиент засчитывается тому, по чьей ссылке он зарегистрировался впервые. Ссылка запоминается на 30 дней.</li>
            <li>Не засчитываем: себя и свои номера, отменённые заказы, клиентов, которые уже были зарегистрированы.</li>
          </ul>
        </section>
      </div>

      <section className="card" aria-label="Как приглашать">
        <h2>{role === "client" ? "Как пригласить друзей" : "Как приглашать гостей — обучение"}</h2>
        {role !== "client" && (
          <p style={{ margin: 0, padding: "12px 14px", borderRadius: "12px", background: "#15263b", color: "#f3e9d8", fontSize: "14px", lineHeight: "20px" }}>
            <b style={{ color: "#c9962f" }}>Главная идея:</b> в бане парится компания из 4–8 человек, а заказывает один. Каждый гость, который отсканирует ваш QR и зарегистрируется, закрепляется за вами. Когда он сделает первый заказ — 1 000 ₽ к выплатам вам.
          </p>
        )}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(260px, 100%), 1fr))", gap: "10px" }}>
          {TIPS[role].map((t) => (
            <div key={t.title} style={{ display: "flex", gap: "10px", padding: "12px", borderRadius: "12px", background: "#f6f3ee" }}>
              <span style={{ fontSize: "24px" }}>{t.icon}</span>
              <span style={{ display: "flex", flexDirection: "column", gap: "2px", fontSize: "14px", lineHeight: "18px" }}>
                <strong style={{ fontSize: "14px" }}>{t.title}</strong>
                {t.text}
              </span>
            </div>
          ))}
        </div>
        {role !== "client" && <span style={{ fontSize: "12px", color: "#8a2c2c" }}>Нельзя: спамить в чатах, обещать скидки сверх 1 000 ₽, регистрировать гостей на свои номера, просить отзывы за деньги.</span>}
      </section>
    </>
  );
}
