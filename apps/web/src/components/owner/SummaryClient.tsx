"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/components/ui";

function left(until: string, now: number) {
  const ms = Math.max(0, new Date(until).getTime() - now);
  const m = Math.floor(ms / 60_000);
  const h = Math.floor(m / 60);
  return h > 0 ? `${h}:${String(m % 60).padStart(2, "0")}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}` : `${String(m).padStart(2, "0")}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;
}

/** Карточка «Новая бронь» со счётчиком на ответ и кнопками «Подтвердить» / «Отклонить» (прототип 5.0). */
export function NewBookingCard({ id, number, title, details, until, footer }: { id: string; number: number; title: string; details: string; until: string; footer?: string }) {
  const router = useRouter();
  const [now, setNow] = useState(() => Date.now());
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  async function act(kind: "confirm" | "reject") {
    setErr(null);
    if (kind === "reject" && reason.trim().length < 3) return setErr("Укажите причину — её увидит клиент.");
    setBusy(true);
    const r = await api<{ error?: string }>(`/api/orders/${id}/${kind}`, "POST", kind === "reject" ? { reason } : undefined);
    setBusy(false);
    if (!r.ok) return setErr(r.data.error === "too_late" ? "Время на подтверждение вышло." : "Статус заявки уже изменился.");
    router.refresh();
  }
  return (
    <section style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "16px", padding: "18px 20px", borderRadius: "14px", background: "#efdcae", border: "2px solid #c9962f" }} aria-label="Новая заявка" data-testid="new-booking">
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", minWidth: "84px" }}>
        <span style={{ fontSize: "28px", fontWeight: 800, fontVariantNumeric: "tabular-nums" }} suppressHydrationWarning data-testid="countdown">
          {left(until, now)}
        </span>
        <span style={{ fontSize: "11px", fontWeight: 800, letterSpacing: ".1em", color: "#7b3f22" }}>НА ОТВЕТ</span>
      </div>
      <a href={`/owner/orders/${id}`} style={{ flex: "1 1 300px", display: "flex", flexDirection: "column", gap: "2px", textDecoration: "none" }}>
        <strong style={{ fontSize: "17px" }}>
          Новая бронь: {title} <span style={{ fontWeight: 600, fontSize: "13px", color: "#5a4a3c" }}>№{number}</span>
        </strong>
        <span style={{ fontSize: "14px", color: "#5a4a3c" }}>{details}</span>
        {footer && <span style={{ fontSize: "14px", fontWeight: 700 }}>{footer}</span>}
      </a>
      <button type="button" disabled={busy} onClick={() => void act("confirm")} style={{ minHeight: "48px", padding: "0 22px", border: 0, borderRadius: "12px", background: "#15263b", color: "#f3e9d8", font: "800 15px var(--font-manrope)", cursor: "pointer" }}>
        Подтвердить
      </button>
      <button type="button" disabled={busy} onClick={() => setRejecting(true)} style={{ minHeight: "48px", padding: "0 18px", border: "1.5px solid #15263b", borderRadius: "12px", background: "transparent", color: "#15263b", font: "700 15px var(--font-manrope)", cursor: "pointer" }}>
        Отклонить
      </button>
      {rejecting && (
        <div style={{ flex: "1 1 100%", display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "flex-end" }}>
          <label className="f" style={{ flex: "1 1 260px" }}>
            ПРИЧИНА ОТКАЗА
            <input value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
          </label>
          <button type="button" disabled={busy} className="pbtn line" onClick={() => void act("reject")}>
            Отклонить заявку
          </button>
        </div>
      )}
      {err && (
        <p role="alert" data-testid="form-error" style={{ flex: "1 1 100%", margin: 0, color: "#8a2c2c", fontWeight: 700 }}>
          {err}
        </p>
      )}
    </section>
  );
}

/** «Скрыть от клиентов» / «Показывать клиентам» в блоке фирменных допов на сводке. */
export function BrandToggle({ code, title, placed, enabled }: { code: string; title: string; placed: boolean; enabled: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      disabled={!enabled || busy}
      aria-label={`${placed ? "Скрыть от клиентов" : "Показывать клиентам"}: ${title}`}
      onClick={async () => {
        setBusy(true);
        await api("/api/owner/brand", "PATCH", { code, status: placed ? "hidden" : "placed" });
        setBusy(false);
        router.refresh();
      }}
      style={{ minHeight: "36px", borderRadius: "8px", border: "1.5px solid #15263b", background: placed ? "transparent" : "#15263b", color: placed ? "#15263b" : "#ffffff", font: "700 13px var(--font-manrope)", cursor: enabled ? "pointer" : "not-allowed", opacity: enabled ? 1 : 0.5 }}
    >
      {placed ? "Скрыть от клиентов" : "Показывать клиентам"}
    </button>
  );
}
