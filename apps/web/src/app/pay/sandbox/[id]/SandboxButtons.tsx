"use client";

import { useState } from "react";

export function SandboxButtons({ id }: { id: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function go(action: "pay" | "decline") {
    setBusy(true);
    setError("");
    const r = await fetch(`/api/pay/sandbox/${encodeURIComponent(id)}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action }) });
    const d = (await r.json().catch(() => ({}))) as { next?: string };
    if (!r.ok || !d.next) {
      setBusy(false);
      return setError("Не получилось. Обновите страницу.");
    }
    window.location.assign(d.next);
  }
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginTop: "6px" }}>
      <button type="button" className="pbtn" disabled={busy} onClick={() => go("pay")} style={{ minHeight: "48px", borderRadius: "12px", border: 0, background: "#c9962f", color: "#15263b", font: "800 16px var(--font-manrope)", cursor: "pointer" }}>
        Оплатить (тестовая карта)
      </button>
      <button type="button" disabled={busy} onClick={() => go("decline")} style={{ minHeight: "44px", borderRadius: "12px", border: "1.5px solid #15263b", background: "#ffffff", color: "#15263b", font: "700 14px var(--font-manrope)", cursor: "pointer" }}>
        Отказаться от оплаты
      </button>
      {error && (
        <p role="alert" style={{ margin: 0, color: "#8a2c2c", fontSize: "14px" }}>
          {error}
        </p>
      )}
    </div>
  );
}
