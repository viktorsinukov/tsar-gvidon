"use client";

import { HydrationGate } from "@/components/HydrationGate";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/components/ui";

/** «Изменить реквизиты»: получатель, расчётный счёт, БИК, банк. Номер счёта после сохранения не показываем целиком. */
export function PayoutDetailsForm({ role, hasDetails }: { role: "owner" | "driver" | "bather"; hasDetails: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [d, setD] = useState({ holder: "", account: "", bik: "", bank: "" });
  const [err, setErr] = useState<string | null>(null);
  async function save() {
    setErr(null);
    const r = await api("/api/account/payout-details", "PUT", { role, ...d, account: d.account.replace(/\s/g, ""), bik: d.bik.replace(/\s/g, "") });
    if (!r.ok) return setErr("Проверьте: счёт — 20 цифр, БИК — 9 цифр.");
    setOpen(false);
    setD({ holder: "", account: "", bik: "", bank: "" });
    router.refresh();
  }
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} style={{ alignSelf: "flex-start", border: 0, padding: 0, background: "transparent", textDecoration: "underline", font: "800 14px var(--font-manrope)", color: "#15263b", cursor: "pointer" }}>
        {hasDetails ? "Изменить реквизиты" : "Добавить реквизиты"}
      </button>
    );
  return (
    <form
      style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(200px, 100%), 1fr))", gap: "10px", alignItems: "end" }}
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <HydrationGate>
        <label className="f">
          ПОЛУЧАТЕЛЬ
          <input value={d.holder} onChange={(e) => setD({ ...d, holder: e.target.value })} placeholder="ООО «Бани Истры» или ФИО" required />
        </label>
        <label className="f">
          РАСЧЁТНЫЙ СЧЁТ
          <input value={d.account} onChange={(e) => setD({ ...d, account: e.target.value })} inputMode="numeric" placeholder="20 цифр" required />
        </label>
        <label className="f">
          БИК
          <input value={d.bik} onChange={(e) => setD({ ...d, bik: e.target.value })} inputMode="numeric" placeholder="9 цифр" required />
        </label>
        <label className="f">
          БАНК
          <input value={d.bank} onChange={(e) => setD({ ...d, bank: e.target.value })} placeholder="Сбербанк" required />
        </label>
        <button type="submit" className="pbtn dark">
          Сохранить реквизиты
        </button>
        <button type="button" className="pbtn line" onClick={() => setOpen(false)}>
          Отмена
        </button>
        {err && (
          <p role="alert" style={{ gridColumn: "1 / -1", margin: 0, color: "#8a2c2c", fontWeight: 700 }}>
            {err}
          </p>
        )}
      </HydrationGate>
    </form>
  );
}
