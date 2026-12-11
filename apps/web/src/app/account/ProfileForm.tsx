"use client";

import { HydrationGate } from "@/components/HydrationGate";
import { useState } from "react";
import { api } from "@/components/ui";
import { rub } from "@/lib/format";

/** Профиль клиента: имя, почта для чеков, адрес по умолчанию, уведомления о статусе и предложения. */
export function ProfileForm({ initial, phone, consentBonus: offered = 0 }: { initial: { name: string; email: string; defaultAddress: string; statusNotify: boolean; marketing: boolean }; phone: string; consentBonus?: number }) {
  const [d, setD] = useState(initial);
  const [consentBonus, setConsentBonus] = useState(offered);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const inp = { height: "44px", boxSizing: "border-box", padding: "0 12px", borderRadius: "12px", border: "1.5px solid #e6e0d6", background: "#ffffff", font: "700 16px var(--font-manrope)", color: "#15263b", letterSpacing: 0, width: "100%" } as const;
  return (
    <form
      className="card"
      aria-label="Профиль"
      onSubmit={async (e) => {
        e.preventDefault();
        const r = await api<{ error?: string; bonus?: number }>("/api/account/profile", "PATCH", d);
        const bonus = r.data.bonus ?? 0;
        if (bonus > 0) setConsentBonus(0);
        setMsg(r.ok ? { ok: true, text: bonus > 0 ? `Профиль сохранён. Начислено ${rub(bonus)} бонусами` : "Профиль сохранён" } : { ok: false, text: "Проверьте имя и почту." });
      }}
    >
      <HydrationGate>
        <h2>Профиль</h2>
        <div className="grid3">
          <label className="f">
            ИМЯ
            <input aria-label="Имя" style={inp} value={d.name} maxLength={80} onChange={(e) => setD({ ...d, name: e.target.value })} />
          </label>
          <label className="f">
            ТЕЛЕФОН
            <input aria-label="Телефон" style={{ ...inp, background: "#f6f3ee" }} value={phone} readOnly />
          </label>
          <label className="f">
            ПОЧТА ДЛЯ ЧЕКОВ
            <input aria-label="Почта для чеков" type="email" style={inp} value={d.email} maxLength={120} onChange={(e) => setD({ ...d, email: e.target.value })} />
          </label>
        </div>
        <div className="grid2">
          <label className="f">
            АДРЕС ПО УМОЛЧАНИЮ
            <input aria-label="Адрес по умолчанию" style={inp} value={d.defaultAddress} maxLength={300} onChange={(e) => setD({ ...d, defaultAddress: e.target.value })} placeholder="СНТ «Истра-2», уч. 12" />
          </label>
          <label className="f">
            СПОСОБ ОПЛАТЫ
            <input aria-label="Способ оплаты" style={{ ...inp, background: "#f6f3ee" }} value="Карта или СБП при оплате (тестовый режим)" readOnly />
          </label>
        </div>
        <label className="chk">
          <input type="checkbox" checked={d.statusNotify} onChange={(e) => setD({ ...d, statusNotify: e.target.checked })} /> SMS и пуш о статусе заказа
        </label>
        <label className="chk">
          <input type="checkbox" checked={d.marketing} onChange={(e) => setD({ ...d, marketing: e.target.checked })} /> Присылать акции и напоминания по SMS и почте{consentBonus > 0 ? ` — +${rub(consentBonus)} бонусами на следующий заказ` : ""}
        </label>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "12px" }}>
          <button type="submit" className="pbtn dark">
            Сохранить профиль
          </button>
          {msg && (
            <span role={msg.ok ? "status" : "alert"} data-testid="profile-message" style={{ fontWeight: 700, color: msg.ok ? "#2f5a3a" : "#8a2c2c" }}>
              {msg.text}
            </span>
          )}
        </div>
        <span className="muted" style={{ fontSize: "12px" }}>
          Данные храним в России по 152-ФЗ. Владелец и банщик видят ваш телефон только за 3 часа до доставки.
        </span>
      </HydrationGate>
    </form>
  );
}
