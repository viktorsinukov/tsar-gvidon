"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/components/ui";

export interface BrandCard {
  code: string;
  tag: string;
  title: string;
  branding: string;
  priceS: string;
  rentS: string;
  status: string | null;
  statusText: string;
  statusFg: string;
  qty: number;
  free: string;
  busy: string;
  busyFg: string;
  bg: string;
  border: string;
  actions: { place: boolean; hide: boolean; buy: boolean; more: boolean };
}

const GREY = "#e2e5ea";
const GFG = "#a09a92";

/** Вкладки категорий и карточки инвентаря (прототип 5.8). Покупка — в тестовом режиме, без полей карты. */
export function BrandClient({ cats, items, brandTariff }: { cats: { id: string; label: string; badge: string }[]; items: (BrandCard & { category: string })[]; brandTariff: boolean }) {
  const router = useRouter();
  const [cat, setCat] = useState(cats[0]?.id ?? "water");
  const [confirm, setConfirm] = useState<{ code: string; more: boolean } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function send(method: "POST" | "PATCH", body: Record<string, unknown>) {
    setBusy(true);
    const r = await api<{ error?: string }>("/api/owner/brand", method, body);
    setBusy(false);
    setErr(r.ok ? null : "Не получилось. Обновите страницу и попробуйте ещё раз.");
    if (r.ok) {
      setConfirm(null);
      router.refresh();
    }
  }

  const list = items.filter((i) => i.category === cat);
  return (
    <>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }} role="tablist" aria-label="Категории фирменных допов">
        {cats.map((c) => {
          const on = c.id === cat;
          return (
            <button key={c.id} type="button" role="tab" aria-selected={on} onClick={() => setCat(c.id)} style={{ minHeight: "36px", padding: "0 14px", borderRadius: "999px", border: `1.5px solid ${on ? "#15263b" : "#e2e5ea"}`, background: on ? "#15263b" : "#ffffff", color: on ? "#ffffff" : "#15263b", font: "700 13px var(--font-manrope)", cursor: "pointer" }}>
              {c.label}
              <span style={{ color: "#c9962f" }}>{c.badge}</span>
            </button>
          );
        })}
      </div>
      {err && (
        <p role="alert" style={{ margin: 0, color: "#8a2c2c", fontWeight: 700 }}>
          {err}
        </p>
      )}
      <div className="brand-grid" data-testid="brand-items">
        {list.map((i) => {
          const a = i.actions;
          const asking = confirm?.code === i.code;
          return (
            <div key={i.code} data-testid={`brand-${i.code}`} style={{ display: "flex", flexDirection: "column", gap: "6px", padding: "12px", borderRadius: "12px", background: i.bg, border: `1.5px solid ${i.border}`, opacity: brandTariff ? 1 : 0.7 }}>
              <div className="ph" style={{ height: "72px" }}>
                {i.tag}
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", gap: "6px", alignItems: "baseline" }}>
                <strong style={{ fontSize: "14px", lineHeight: "18px" }}>{i.title}</strong>
                <span style={{ fontSize: "12px", fontWeight: 800, whiteSpace: "nowrap" }}>{i.rentS}</span>
              </div>
              <span className="muted" style={{ fontSize: "11px", lineHeight: "15px" }}>
                Брендирование: {i.branding}
              </span>
              <span style={{ fontSize: "12px", fontWeight: 800, color: i.statusFg }} data-testid="brand-status">
                {i.statusText}
              </span>
              {i.status ? (
                <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: "12px" }}>
                    <span>У вас</span>
                    <span style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                      <strong data-testid="brand-qty">{i.qty} шт</strong>
                      <button type="button" disabled={!a.more || busy} aria-label={`Докупить: ${i.title}`} onClick={() => setConfirm({ code: i.code, more: true })} style={{ height: "24px", padding: "0 8px", borderRadius: "6px", border: `1px solid ${a.more ? "#15263b" : GREY}`, background: "#ffffff", font: "700 11px var(--font-manrope)", color: a.more ? "#15263b" : GFG, cursor: a.more ? "pointer" : "not-allowed" }}>
                        + докупить
                      </button>
                    </span>
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: "2px", padding: "6px 8px", borderRadius: "8px", background: "#ffffff", fontSize: "11px", lineHeight: "15px" }}>
                    <strong style={{ color: i.busyFg }}>{i.free}</strong>
                    <span className="muted">{i.busy}</span>
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "4px" }}>
                    <button type="button" disabled={!a.place || busy} aria-label={`Разместить для клиента: ${i.title}`} onClick={() => void send("PATCH", { code: i.code, status: "placed" })} style={{ minHeight: "32px", borderRadius: "7px", border: 0, background: a.place ? "#c9962f" : GREY, color: a.place ? "#15263b" : GFG, font: "800 11px var(--font-manrope)", cursor: a.place ? "pointer" : "not-allowed" }}>
                      Разместить для клиента
                    </button>
                    <button type="button" disabled={!a.hide || busy} aria-label={`Скрыть от клиентов: ${i.title}`} onClick={() => void send("PATCH", { code: i.code, status: "hidden" })} style={{ minHeight: "32px", borderRadius: "7px", border: `1.5px solid ${a.hide ? "#15263b" : GREY}`, background: a.hide ? "#ffffff" : GREY, color: a.hide ? "#15263b" : GFG, font: "700 11px var(--font-manrope)", cursor: a.hide ? "pointer" : "not-allowed" }}>
                      Скрыть от клиентов
                    </button>
                  </div>
                </div>
              ) : (
                <button type="button" disabled={!a.buy || busy} onClick={() => setConfirm({ code: i.code, more: false })} style={{ minHeight: "34px", borderRadius: "8px", border: 0, background: a.buy ? "#c9962f" : GREY, color: a.buy ? "#15263b" : GFG, font: "800 12px var(--font-manrope)", cursor: a.buy ? "pointer" : "not-allowed" }}>
                  Купить · {i.priceS}
                </button>
              )}
              {asking && (
                <div style={{ display: "flex", flexDirection: "column", gap: "6px", padding: "8px", borderRadius: "8px", background: "#ffffff", border: "1.5px dashed #c9962f", fontSize: "12px" }} data-testid="brand-confirm">
                  <span>
                    {confirm.more ? "Ещё 1 шт" : "Покупка"} · {i.priceS}. Тестовый режим: деньги не списываются.
                  </span>
                  <button type="button" disabled={busy} onClick={() => void send("POST", { code: i.code, more: confirm.more, method: "card", consent: true })} style={{ minHeight: "32px", borderRadius: "7px", border: 0, background: "#15263b", color: "#f3e9d8", font: "800 12px var(--font-manrope)", cursor: "pointer" }}>
                    Оплатить {i.priceS}
                  </button>
                  <button type="button" onClick={() => setConfirm(null)} style={{ minHeight: "28px", border: 0, background: "transparent", textDecoration: "underline", font: "700 12px var(--font-manrope)", color: "#15263b", cursor: "pointer" }}>
                    Отмена
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}
