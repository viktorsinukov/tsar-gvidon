"use client";

import { HydrationGate } from "@/components/HydrationGate";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/components/ui";

/** «Изменить номер» и «Вернуть деньги» в строке подаренного сертификата. */
export function GiftedActions({ id }: { id: string }) {
  const router = useRouter();
  const [edit, setEdit] = useState(false);
  const [phone, setPhone] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  if (asking)
    return (
      <span style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "12px" }}>
        Вернуть деньги? Получатель не сможет воспользоваться подарком.
        <span style={{ display: "flex", gap: "6px" }}>
          <button
            type="button"
            className="pbtn dark"
            style={{ minHeight: "44px", fontSize: "12px", padding: "0 10px" }}
            onClick={async () => {
              await api(`/api/certificates/${id}`, "PATCH", { action: "refund" });
              setAsking(false);
              router.refresh();
            }}
          >
            Да, вернуть
          </button>
          <button type="button" onClick={() => setAsking(false)} style={{ border: 0, background: "none", fontWeight: 700, cursor: "pointer" }}>
            Нет
          </button>
        </span>
      </span>
    );
  if (edit)
    return (
      <form
        style={{ display: "flex", flexDirection: "column", gap: "6px" }}
        onSubmit={async (e) => {
          e.preventDefault();
          const r = await api(`/api/certificates/${id}`, "PATCH", { action: "phone", phone });
          if (!r.ok) return setErr(r.status === 422 ? "Проверьте номер" : "Уже активирован");
          setEdit(false);
          router.refresh();
        }}
      >
        <HydrationGate>
          <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+7 900 000-00-00" aria-label="Новый номер получателя" style={{ height: "36px", padding: "0 8px", borderRadius: "8px", border: "1.5px solid #e6e0d6", font: "600 14px var(--font-manrope)" }} />
          <button type="submit" className="pbtn dark" style={{ minHeight: "44px", fontSize: "14px" }}>
            Сохранить номер
          </button>
          {err && <span style={{ color: "#8a2c2c", fontSize: "12px" }}>{err}</span>}
        </HydrationGate>
      </form>
    );
  return (
    <span style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
      <button type="button" onClick={() => setEdit(true)} style={{ border: 0, background: "none", padding: 0, fontWeight: 700, fontSize: "14px", textDecoration: "underline", cursor: "pointer", color: "#15263b", textAlign: "left" }}>
        Изменить номер
      </button>
      <button
        type="button"
        onClick={() => setAsking(true)}
        style={{ border: 0, background: "none", padding: 0, fontWeight: 700, fontSize: "14px", textDecoration: "underline", cursor: "pointer", color: "#7b3f22", textAlign: "left" }}
      >
        Вернуть деньги
      </button>
    </span>
  );
}

const ERR: Record<string, string> = {
  not_found: "Сертификат с таким кодом не найден или ещё не отправлен.",
  already_yours: "Этот сертификат уже у вас.",
  already_active: "Сертификат уже активирован другим получателем.",
  too_many: "Слишком много попыток. Попробуйте через час.",
  invalid_code: "Неверный код из SMS.",
};

/** «Есть код с открытки?»: код сертификата → SMS на привязанный номер → код из SMS. */
export function ClaimForm() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [otp, setOtp] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  return (
    <form
      style={{ display: "flex", flexDirection: "column", gap: "8px" }}
      onSubmit={async (e) => {
        e.preventDefault();
        setMsg(null);
        const r = await api<{ sentTo?: string; error?: string }>("/api/certificates/claim", "POST", sentTo ? { code, otp } : { code });
        if (!r.ok) return setMsg({ ok: false, t: ERR[r.data.error ?? ""] ?? "Не получилось. Проверьте код." });
        if (!sentTo && r.data.sentTo) {
          setSentTo(r.data.sentTo);
          return setMsg({ ok: true, t: `Отправили SMS-код на ${r.data.sentTo}. Введите его ниже.` });
        }
        setMsg({ ok: true, t: "Сертификат теперь у вас." });
        setSentTo(null);
        setCode("");
        setOtp("");
        router.refresh();
      }}
    >
      <HydrationGate>
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="GVD-____-__" aria-label="Код сертификата" disabled={Boolean(sentTo)} style={{ flex: "1 1 180px", height: "48px", padding: "0 14px", borderRadius: "12px", border: "1.5px solid #e6e0d6", font: "700 16px var(--font-manrope)", letterSpacing: ".08em" }} />
          {sentTo && <input value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" placeholder="Код из SMS" aria-label="Код из SMS для сертификата" style={{ flex: "1 1 120px", height: "48px", padding: "0 14px", borderRadius: "12px", border: "1.5px solid #e6e0d6", font: "700 16px var(--font-manrope)" }} />}
          <button type="submit" className="pbtn dark" style={{ minHeight: "48px" }}>
            {sentTo ? "Подтвердить" : "Активировать"}
          </button>
        </div>
        {msg && (
          <span role={msg.ok ? "status" : "alert"} data-testid="claim-message" style={{ fontSize: "14px", color: msg.ok ? "#2f5a3a" : "#8a2c2c", fontWeight: 600 }}>
            {msg.t}
          </span>
        )}
      </HydrationGate>
    </form>
  );
}
