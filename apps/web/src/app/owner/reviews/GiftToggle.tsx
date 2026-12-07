"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/components/ui";

const TEXT: Record<string, string> = { discount10: "Скидка 10 % на следующий заказ", brooms: "Веники в подарок к следующему заказу" };

/** Переключатель «Подарок за отзыв» и выбор подарка. */
export function GiftToggle({ bathId, gift }: { bathId: string | null; gift: string | null }) {
  const router = useRouter();
  const [choosing, setChoosing] = useState(false);
  const on = Boolean(gift);
  async function set(g: string | null) {
    await api("/api/owner/review-gift", "PATCH", { bathId, gift: g });
    setChoosing(false);
    router.refresh();
  }
  return (
    <>
      <button type="button" role="switch" aria-checked={on} aria-label="Подарок за отзыв" onClick={() => void set(on ? null : (gift ?? "discount10"))} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", padding: "12px", borderRadius: "12px", border: `1.5px solid ${on ? "#3e6a4a" : "#e2e5ea"}`, background: on ? "#e5f4e4" : "#ffffff", font: "800 14px var(--font-manrope)", color: "#15263b", cursor: "pointer" }}>
        {on ? "Включено" : "Выключено"}
        <span style={{ position: "relative", width: "40px", height: "22px", borderRadius: "11px", background: on ? "#3e6a4a" : "#a09a92" }}>
          <span style={{ position: "absolute", top: "3px", left: on ? "21px" : "3px", width: "16px", height: "16px", borderRadius: "50%", background: "#ffffff" }} />
        </span>
      </button>
      {on && (
        <span style={{ fontSize: "14px" }} data-testid="gift-kind">
          {TEXT[gift ?? ""] ?? "Подарок"} ·{" "}
          <button type="button" onClick={() => setChoosing((c) => !c)} style={{ border: 0, padding: 0, background: "transparent", textDecoration: "underline", font: "800 14px var(--font-manrope)", color: "#15263b", cursor: "pointer" }}>
            изменить
          </button>
        </span>
      )}
      {choosing && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }} role="radiogroup" aria-label="Какой подарок">
          {Object.entries(TEXT).map(([k, v]) => (
            <button key={k} type="button" role="radio" aria-checked={gift === k} onClick={() => void set(k)} className={gift === k ? "pill navy" : "pill"} style={{ border: 0, cursor: "pointer" }}>
              {v}
            </button>
          ))}
        </div>
      )}
      <span style={{ fontSize: "12px", color: "#5a4a3c", lineHeight: "17px" }}>{on ? "Клиент видит подарок в карточке бани и после сдачи. Скидку даёте вы — платформа за это не берёт." : "Подарка нет. Отзывы оставляют реже — включите в любой момент."}</span>
    </>
  );
}
