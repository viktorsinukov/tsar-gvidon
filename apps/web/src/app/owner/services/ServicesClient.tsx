"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/components/ui";

function useAction() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const run = async (url: string, body: unknown) => {
    setBusy(true);
    await api(url, "POST", body);
    setBusy(false);
    router.refresh();
  };
  return { busy, run };
}

const NAME = { start: "Старт", priority: "Приоритет без бренда", brand: "Бренд" } as const;
type Code = keyof typeof NAME;

/** Кнопка тарифа и подтверждение перехода (прототип 5.7). «Бренд» — по заявке: брендирование и проверка. */
export function TariffActions({ code, current, brandRequested }: { code: Code; current: Code; brandRequested: boolean }) {
  const { busy, run } = useAction();
  const [asking, setAsking] = useState(false);
  const btn = { minHeight: "48px", width: "100%", borderRadius: "12px", border: 0, font: "800 16px var(--font-manrope)", cursor: "pointer" } as const;
  if (code === current)
    return (
      <button type="button" disabled style={{ ...btn, background: "#e6e0d6", color: "#5a4a3c", cursor: "default" }}>
        Текущий тариф
      </button>
    );
  if (code === "brand" && brandRequested) return <p style={{ margin: 0, fontSize: "14px", fontWeight: 700, color: "#3e6a4a" }}>Заявка отправлена — менеджер свяжется с вами.</p>;
  if (code !== "brand" && current === "brand") return <p style={{ margin: 0, fontSize: "14px", color: "#5a4a3c" }}>Смена с «Бренда» — по договору, через менеджера.</p>;
  const text =
    code === "brand"
      ? "Заявка на тариф «Бренд»: пришлём макет логотипа по фото вашей бани и набор фирменного текстиля. Комиссия 7 % — после проверки брендирования."
      : `Переход с «${NAME[current]}» на «${NAME[code]}». Комиссия ${code === "priority" ? "10 %, абонплата 5 000 ₽/мес списывается из выплат" : "15 %, позиции в поиске станут стартовыми"}.`;
  return asking ? (
    <div style={{ display: "flex", flexDirection: "column", gap: "8px", padding: "10px", borderRadius: "12px", border: "1.5px solid #15263b", background: "#ffffff" }} data-testid={`confirm-${code}`}>
      <span style={{ fontSize: "14px", lineHeight: "18px" }}>{text}</span>
      <div style={{ display: "flex", gap: "8px" }}>
        <button type="button" disabled={busy} className="pbtn dark" onClick={() => void run("/api/owner/tariff", code === "brand" ? { action: "request_brand" } : { action: "switch", tariff: code })}>
          Подтвердить
        </button>
        <button type="button" className="pbtn line" onClick={() => setAsking(false)}>
          Отмена
        </button>
      </div>
    </div>
  ) : (
    <button type="button" onClick={() => setAsking(true)} style={{ ...btn, background: "#c9962f", color: "#15263b" }}>
      {code === "brand" ? "Подать заявку на бренд" : "Перейти на этот тариф"}
    </button>
  );
}

export function ServiceToggle({ code, active, title }: { code: string; active: boolean; title: string }) {
  const { busy, run } = useAction();
  return (
    <button
      type="button"
      disabled={busy}
      aria-label={`${active ? "Отключить" : "Подключить"}: ${title}`}
      onClick={() => void run("/api/owner/services", { code, active: !active })}
      style={{ minHeight: "44px", padding: "0 14px", borderRadius: "8px", border: active ? "1.5px solid #15263b" : 0, background: active ? "transparent" : "#c9962f", font: "800 14px var(--font-manrope)", color: "#15263b", cursor: "pointer" }}
    >
      {active ? "Отключить" : "Подключить"}
    </button>
  );
}

export function BoostButton({ bathId, title, extend }: { bathId: string; title: string; extend: boolean }) {
  const { busy, run } = useAction();
  return (
    <button type="button" className="pbtn" disabled={busy} aria-label={`Поднять: ${title}`} onClick={() => void run("/api/owner/boost", { bathId })}>
      {extend ? "Продлить на 7 дней" : "Поднять"}
    </button>
  );
}
