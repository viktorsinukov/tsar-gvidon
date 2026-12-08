"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, Button, Notice, NumberInput } from "@/components/ui";

const ERR: Record<string, string> = {
  taken: "Рейс уже забрал другой водитель.",
  no_vehicle: "Нужна проверенная машина — добавьте её в «Транспорт».",
  not_verified: "Сначала дождитесь проверки документов.",
  own_order: "Это ваш собственный заказ.",
};

export function FeedActions({ tripId, fits, myOffer }: { tripId: string; fits: boolean; myOffer: { price: number; status: string } | null }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [offering, setOffering] = useState(false);
  const [price, setPrice] = useState<number | null>(null);
  const [msg, setMsg] = useState<{ kind: "error" | "success"; text: string } | null>(null);

  async function run(url: string, body?: unknown, ok?: string) {
    setBusy(true);
    setMsg(null);
    const r = await api<{ error?: string }>(url, "POST", body);
    setBusy(false);
    if (!r.ok) return setMsg({ kind: "error", text: ERR[r.data.error ?? ""] ?? "Не получилось." });
    if (ok) setMsg({ kind: "success", text: ok });
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-end gap-2">
        <Button disabled={busy || !fits} onClick={() => void run(`/api/trips/${tripId}/take`, undefined)}>
          Взять
        </Button>
        <Button variant="secondary" disabled={busy || !fits} onClick={() => setOffering((v) => !v)}>
          Предложить цену
        </Button>
        {myOffer?.status === "pending" && (
          <span className="text-sm text-ink/70" data-testid="my-offer">
            Ваше предложение: {Math.round(myOffer.price / 100)} ₽ — ждёт решения владельца
          </span>
        )}
      </div>
      {offering && (
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1 text-sm">
            <span className="font-medium">Ваша цена, ₽ (до комиссии 10 %)</span>
            <NumberInput value={price} onChange={setPrice} min={100} max={100000} aria-label="Ваша цена" />
          </label>
          <Button disabled={busy || !price || price < 100} onClick={() => void run(`/api/trips/${tripId}/offer`, { priceRub: price }, "Предложение отправлено владельцу.").then(() => setOffering(false))}>
            Отправить
          </Button>
        </div>
      )}
      {msg && (
        <Notice kind={msg.kind} testId={msg.kind === "error" ? "form-error" : undefined}>
          {msg.text}
        </Notice>
      )}
    </div>
  );
}

/** «На линии» в колонке кабинета водителя (прототип 8.x): зелёная точка, город и радиус под ней. */
export function OnLineToggle({ onLine, verified, area }: { onLine: boolean; verified: boolean; area?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [on, setOn] = useState(onLine);
  return (
    <label style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px", padding: "8px 14px", color: on ? "#7fd18b" : "#c9b9a3", font: "700 14px var(--font-manrope)", cursor: verified ? "pointer" : "default" }}>
      <input
        type="checkbox"
        style={{ width: "18px", height: "18px", accentColor: "#3fbf55" }}
        checked={on}
        disabled={busy || !verified}
        aria-label="На линии"
        onChange={async (e) => {
          const next = e.target.checked;
          setOn(next);
          setBusy(true);
          const r = await api("/api/driver/profile", "PATCH", { onLine: next });
          setBusy(false);
          if (!r.ok) setOn(!next);
          router.refresh();
        }}
      />
      {on ? "● на линии" : "не на линии"}
      {area && <span style={{ width: "100%", fontSize: "12px", fontWeight: 500, color: "#c9b9a3" }}>{area}</span>}
    </label>
  );
}
