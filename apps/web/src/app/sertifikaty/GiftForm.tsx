"use client";

import { HydrationGate } from "@/components/HydrationGate";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

const REC = 10_000;
const rub = (n: number) => `${n.toLocaleString("ru-RU").replace(/\u00a0|,/g, " ")} ₽`;
const KEY = "gv_gift_draft";

interface Draft {
  amt: number;
  name: string;
  phone: string;
  tgt: "recipient" | "buyer";
  email: string;
  when: "now" | "date";
  date: string;
  time: string;
  from: string;
  wish: string;
}

const MON = ["ЯНВ", "ФЕВ", "МАР", "АПР", "МАЯ", "ИЮН", "ИЮЛ", "АВГ", "СЕН", "ОКТ", "НОЯ", "ДЕК"];

/** Оформление сертификата и «Так это увидит получатель» по прототипу «1с. Подарить сертификат». */
export function GiftForm({ loggedIn, buyerPhone, buyerName }: { loggedIn: boolean; buyerPhone: string; buyerName: string }) {
  const router = useRouter();
  const [d, setD] = useState<Draft>({ amt: 15_000, name: "", phone: "", tgt: "recipient", email: "", when: "now", date: "", time: "09:00", from: buyerName, wish: "С днём рождения! Попарься как царь" });
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const set = (p: Partial<Draft>) => setD((x) => ({ ...x, ...p }));

  // Вернулись после входа — восстанавливаем заполненную форму.
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(KEY);
      if (raw) {
        setD((x) => ({ ...x, ...(JSON.parse(raw) as Partial<Draft>) }));
        sessionStorage.removeItem(KEY);
      }
    } catch {
      /* хранилище недоступно — просто начнём с пустой формы */
    }
  }, []);

  const chip = (on: boolean) => ({ minHeight: "44px", padding: "0 16px", borderRadius: "999px", border: `1.5px solid ${on ? "#15263b" : "#e6e0d6"}`, background: on ? "#15263b" : "#ffffff", color: on ? "#ffffff" : "#15263b", font: "700 14px var(--font-manrope)", cursor: "pointer" }) as const;
  const hint = d.amt < REC ? `⚠ Рекомендуем дарить от ${rub(REC)}: в среднем столько стоят сутки бани с доставкой. С меньшей суммой получателю придётся доплачивать.` : `✓ Хватит на сутки бани с доставкой${d.amt >= 15_000 ? " и ещё на чан или банщика" : ""}. Остаток останется на сертификате.`;
  const smsWhen = d.when === "date" && d.date ? `${Number(d.date.slice(8, 10))} ${MON[Number(d.date.slice(5, 7)) - 1]}, ${d.time}` : "СРАЗУ ПОСЛЕ ОПЛАТЫ";
  const exp = new Date();
  exp.setFullYear(exp.getFullYear() + 1);

  async function pay() {
    setError(null);
    if (!d.name.trim() || !d.phone.trim()) return setError("Укажите имя и телефон получателя.");
    if (!d.from.trim()) return setError("Укажите, от кого подарок.");
    if (d.when === "date" && !d.date) return setError("Выберите дату вручения.");
    if (!loggedIn) {
      try {
        sessionStorage.setItem(KEY, JSON.stringify(d));
      } catch {
        /* без хранилища форму придётся заполнить заново */
      }
      router.push(`/login?next=${encodeURIComponent("/sertifikaty")}`);
      return;
    }
    setBusy(true);
    const r = await fetch("/api/certificates", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ amount: d.amt, recipientName: d.name, recipientPhone: d.phone, fromName: d.from, message: d.wish, emailTo: d.tgt, email: d.email.trim() || null, sendAt: d.when === "date" ? `${d.date}T${d.time}` : null, method: "card", consent }),
    });
    const res = (await r.json().catch(() => ({}))) as { code?: string; error?: string; fields?: string[]; confirmationUrl?: string | null };
    // ЮKassa: страница оплаты; после неё — «Мои сертификаты»
    if (r.ok && res.confirmationUrl) {
      window.location.assign(res.confirmationUrl);
      return;
    }
    setBusy(false);
    if (!r.ok || !res.code) return setError(res.error === "invalid_phone" ? "Проверьте телефон получателя: нужен российский мобильный." : res.error === "bad_date" ? "Дата вручения — не раньше сегодняшнего дня и не позже чем через год." : res.error === "payment_unavailable" ? "Платёжный сервис сейчас не отвечает. Попробуйте через минуту." : res.fields?.includes("email") ? "Проверьте почту." : "Не удалось оформить сертификат.");
    setDone(res.code);
  }

  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: "24px", alignItems: "flex-start" }}>
      <form
        className="card"
        style={{ gap: "16px", flex: "999 1 520px", minWidth: 0 }}
        aria-label="Оформление сертификата"
        onSubmit={(e) => {
          e.preventDefault();
          void pay();
        }}
      >
        <HydrationGate>
          <h2>Сумма подарка</h2>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }} role="radiogroup" aria-label="Сумма подарка">
            {(
              [
                [5000, "мало на сутки"],
                [10000, "рекомендуем"],
                [15000, "баня + чан"],
                [25000, "баня + банщик"],
              ] as const
            ).map(([v, sub]) => (
              <button key={v} type="button" role="radio" aria-checked={d.amt === v} onClick={() => set({ amt: v })} style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", justifyContent: "center", minWidth: "120px", minHeight: "64px", padding: "6px 14px", borderRadius: "12px", border: `2px solid ${v === d.amt ? "#15263b" : v === REC ? "#c9962f" : "#e6e0d6"}`, background: v === d.amt ? "#fbf3e0" : "#ffffff", color: "#15263b", font: "800 18px var(--font-manrope)", cursor: "pointer", textAlign: "left" }}>
                {rub(v)}
                <span style={{ fontSize: "11px", fontWeight: 700, color: v < REC ? "#8a2c2c" : v === REC ? "#7b5a12" : "#5a4a3c" }}>{sub}</span>
              </button>
            ))}
          </div>
          <div style={{ display: "flex", alignItems: "flex-end", gap: "10px", flexWrap: "wrap" }}>
            <div className="f" style={{ flex: "0 0 220px" }}>
              СВОЯ СУММА
              <span style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                <button type="button" aria-label="Уменьшить сумму" onClick={() => set({ amt: Math.max(500, d.amt - 500) })} style={{ width: "40px", height: "48px", borderRadius: "12px", border: "1.5px solid #e6e0d6", background: "#ffffff", font: "800 18px var(--font-manrope)", cursor: "pointer" }}>
                  −
                </button>
                <span style={{ flex: 1, height: "48px", borderRadius: "12px", border: "1.5px solid #15263b", background: "#ffffff", display: "flex", alignItems: "center", justifyContent: "center", font: "800 18px var(--font-manrope)", letterSpacing: 0, color: "#15263b" }} data-testid="gift-amount">
                  {rub(d.amt)}
                </span>
                <button type="button" aria-label="Увеличить сумму" onClick={() => set({ amt: Math.min(200_000, d.amt + 500) })} style={{ width: "40px", height: "48px", borderRadius: "12px", border: "1.5px solid #e6e0d6", background: "#ffffff", font: "800 18px var(--font-manrope)", cursor: "pointer" }}>
                  +
                </button>
              </span>
            </div>
            <span style={{ flex: "1 1 220px", padding: "10px 12px", borderRadius: "12px", background: d.amt < REC ? "#fbebeb" : "#e5f4e4", fontSize: "14px", lineHeight: "18px" }}>{hint}</span>
          </div>

          <h2>Кому дарим</h2>
          <div className="grid2" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(220px, 100%), 1fr))", gap: "12px" }}>
            <label className="f">
              ИМЯ ПОЛУЧАТЕЛЯ
              <input value={d.name} onChange={(e) => set({ name: e.target.value })} maxLength={60} placeholder="Олег" required />
            </label>
            <label className="f">
              ТЕЛЕФОН ПОЛУЧАТЕЛЯ *
              <input value={d.phone} onChange={(e) => set({ phone: e.target.value })} type="tel" inputMode="tel" placeholder="+7 900 000-00-00" required />
            </label>
          </div>
          <span className="muted" style={{ fontSize: "12px", lineHeight: "17px" }}>
            Сертификат привязываем к этому номеру. По нему получатель войдёт в кабинет и увидит подарок. Ошиблись — номер можно поменять, пока подарок не активирован.
          </span>
          <span className="tag">КУДА ОТПРАВИТЬ ОТКРЫТКУ С КОДОМ</span>
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            <button type="button" aria-pressed={d.tgt === "recipient"} onClick={() => set({ tgt: "recipient" })} style={chip(d.tgt === "recipient")}>
              На почту получателя
            </button>
            <button type="button" aria-pressed={d.tgt === "buyer"} onClick={() => set({ tgt: "buyer" })} style={chip(d.tgt === "buyer")}>
              Мне — вручу сам
            </button>
          </div>
          <label className="f">
            {d.tgt === "recipient" ? "ПОЧТА ПОЛУЧАТЕЛЯ" : "ВАША ПОЧТА"}
            <input value={d.email} onChange={(e) => set({ email: e.target.value })} type="email" placeholder={d.tgt === "recipient" ? "oleg@mail.ru" : "marina@mail.ru"} />
          </label>
          <span className="muted" style={{ fontSize: "12px", lineHeight: "17px" }}>
            {d.tgt === "recipient" ? "Открытка придёт получателю вместе с SMS. Почта не обязательна — хватит телефона." : "Открытку пришлём вам — распечатайте и вручите. Получателю придёт только SMS о подарке, в выбранное время."}
          </span>
          <span className="tag">КОГДА ВРУЧИТЬ</span>
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            <button type="button" aria-pressed={d.when === "now"} onClick={() => set({ when: "now" })} style={chip(d.when === "now")}>
              Сразу после оплаты
            </button>
            <button type="button" aria-pressed={d.when === "date"} onClick={() => set({ when: "date" })} style={chip(d.when === "date")}>
              В день праздника
            </button>
          </div>
          {d.when === "date" && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(180px, 100%), 1fr))", gap: "12px" }}>
              <label className="f">
                ДАТА
                <input type="date" value={d.date} onChange={(e) => set({ date: e.target.value })} />
              </label>
              <label className="f">
                ВРЕМЯ
                <input type="time" value={d.time} onChange={(e) => set({ time: e.target.value })} />
              </label>
            </div>
          )}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(220px, 100%), 1fr))", gap: "12px" }}>
            <label className="f">
              ОТ КОГО
              <input value={d.from} onChange={(e) => set({ from: e.target.value })} maxLength={60} placeholder="Марина" />
            </label>
            <label className="f">
              ВАШ ТЕЛЕФОН
              <input value={loggedIn ? buyerPhone : ""} readOnly placeholder="подтвердим по SMS при оплате" aria-label="Ваш телефон" />
            </label>
          </div>
          <label className="f">
            ПОЖЕЛАНИЕ
            <textarea value={d.wish} onChange={(e) => set({ wish: e.target.value })} maxLength={300} rows={3} style={{ height: "auto", minHeight: "88px", padding: "12px 14px" }} />
          </label>
          <label style={{ display: "flex", gap: "10px", alignItems: "flex-start", fontSize: "14px", lineHeight: "18px" }}>
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} style={{ width: "18px", height: "18px", accentColor: "#15263b" }} />
            <span>
              Согласен с <a href="/legal/offer-client">офертой</a> и подтверждаю, что получатель согласен получить SMS о подарке на этот номер
            </span>
          </label>
          {error && (
            <p role="alert" data-testid="form-error" style={{ margin: 0, padding: "10px 12px", borderRadius: "12px", background: "#fbebeb", color: "#8a2c2c", fontWeight: 600, fontSize: "14px" }}>
              {error}
            </p>
          )}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "16px", flexWrap: "wrap", paddingTop: "8px", borderTop: "1px solid #e6e0d6" }}>
            <div style={{ display: "flex", flexDirection: "column" }}>
              <strong style={{ fontSize: "28px" }}>{rub(d.amt)}</strong>
              <span className="muted" style={{ fontSize: "14px" }}>можно тратить частями · действует 12 месяцев</span>
            </div>
            {done ? (
              <span style={{ display: "inline-flex", alignItems: "center", minHeight: "48px", padding: "0 20px", borderRadius: "12px", background: "#e5f4e4", color: "#2f5a3a", fontWeight: 800 }} data-testid="gift-paid">
                ✓ Оплачено — сертификат {done}
              </span>
            ) : (
              <button type="submit" className="pbtn" disabled={busy || (loggedIn && !consent)} style={{ border: 0, cursor: "pointer", opacity: busy || (loggedIn && !consent) ? 0.6 : 1 }}>
                {loggedIn ? `Оплатить ${rub(d.amt)}` : `Войти и оплатить ${rub(d.amt)}`}
              </button>
            )}
          </div>
          <span className="muted" style={{ fontSize: "12px", lineHeight: "17px" }}>
            Тестовый режим оплаты: деньги не списываются. Пока получатель не активировал сертификат, можно вернуть деньги в кабинете. Минимальной суммы нет, рекомендуем от {rub(REC)}.
          </span>
          {done && (
            <a href="/account/certificates" style={{ fontWeight: 700 }}>
              Открыть «Мои сертификаты» →
            </a>
          )}
        </HydrationGate>
      </form>

      <div style={{ flex: "1 1 360px", minWidth: 0, display: "flex", flexDirection: "column", gap: "12px" }} aria-label="Так это увидит получатель">
        <span className="tag">ТАК ЭТО УВИДИТ ПОЛУЧАТЕЛЬ</span>
        <div style={{ borderRadius: "20px", background: "linear-gradient(135deg,#2b4468,#15263b)", border: "3px solid #c9962f", padding: "22px 24px", display: "flex", flexDirection: "column", gap: "10px", minHeight: "220px", color: "#f3e9d8", boxShadow: "0 1px 2px rgba(21,38,59,.08), 0 6px 20px rgba(21,38,59,.08)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
            <span style={{ fontFamily: "var(--font-monomakh), serif", fontSize: "28px" }}>Царь Гвидон</span>
            <span style={{ fontSize: "11px", color: "#d9a532" }}>до {exp.toLocaleDateString("ru-RU", { day: "numeric", month: "short", year: "numeric" })}</span>
          </div>
          <span style={{ fontFamily: "var(--font-monomakh), serif", fontSize: "32px", color: "#d9a532", marginTop: "12px" }}>Баня в подарок</span>
          <span style={{ fontSize: "16px" }}>
            {d.name || "Получатель"}
            {d.from ? `, от ${d.from}` : ""}
            {d.wish ? `: «${d.wish}»` : ""}
          </span>
          <span style={{ marginTop: "auto", font: "700 14px var(--font-manrope)", letterSpacing: ".1em" }}>{done ?? "GVD-XXXX-XX"} · {rub(d.amt)}</span>
        </div>
        <div className="card" style={{ gap: "6px" }}>
          <span className="tag">SMS · {smsWhen}</span>
          <span style={{ fontSize: "14px", lineHeight: "20px" }}>
            {d.name || "Олег"}, {d.from || "Марина"} дарит вам {rub(d.amt)} на баню «Царь Гвидон»! Подарок уже ждёт вас: войдите по этому номеру. Код {done ?? "GVD-XXXX-XX"}
          </span>
        </div>
        <div className="card" style={{ gap: "6px" }}>
          <span className="tag">ПИСЬМО · {d.email ? (d.tgt === "recipient" ? d.email.toUpperCase() : `ВАМ, ${d.email.toUpperCase()}`) : "ЕСЛИ УКАЖЕТЕ ПОЧТУ"}</span>
          <span style={{ fontSize: "14px", lineHeight: "20px" }}>Открытку можно распечатать и вручить лично. В письме код и ссылка для входа.</span>
        </div>
        <div className="card" style={{ gap: "6px", background: "#fbf3e0" }}>
          <span className="tag">ЕСЛИ У ПОЛУЧАТЕЛЯ НЕТ ПРОФИЛЯ</span>
          <span style={{ fontSize: "14px", lineHeight: "20px" }}>Ничего страшного: сертификат лежит на номере. Как только он зарегистрируется по SMS с этим телефоном — подарок сразу во вкладке «Сертификаты».</span>
        </div>
      </div>
    </div>
  );
}
