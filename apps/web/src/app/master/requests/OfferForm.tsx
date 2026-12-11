"use client";

import { HydrationGate } from "@/components/HydrationGate";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/components/ui";

const rubR = (r: number) => `${r.toLocaleString("ru-RU")} ₽`;

/** «Ваше предложение» (прототип 10.1): цена за всё с выездом, что входит, сообщение клиенту. */
export function OfferForm({ requestId, offerId: offerIdProp, initial, status: statusProp }: { requestId: string; offerId: string | null; initial: { price: number; includes: string; message: string }; status: string | null }) {
  const router = useRouter();
  // Своё состояние предложения: кнопки «Задать вопрос» и «Отозвать» работают сразу, не дожидаясь обновления страницы
  const [mine, setMine] = useState<{ id: string | null; status: string | null }>({ id: offerIdProp, status: statusProp });
  const offerId = mine.id ?? offerIdProp;
  const status = mine.id ? mine.status : statusProp;
  const [price, setPrice] = useState(initial.price);
  const [includes, setIncludes] = useState(initial.includes);
  const [message, setMessage] = useState(initial.message);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [hidden, setHidden] = useState(false);
  const net = Math.round(price * 0.9);
  const step = { width: "36px", height: "36px", borderRadius: "12px", border: "1.5px solid #e6e0d6", background: "#ffffff", font: "800 18px var(--font-manrope)", cursor: "pointer" } as const;
  const ERR: Record<string, string> = { closed: "Заявка уже закрыта — клиент выбрал мастера или срок вышел.", too_far: "Адрес дальше вашего радиуса выезда.", bad_price: "Цена — от 500 ₽.", own: "Это ваш собственный заказ." };
  if (hidden) return <p className="muted">Заявка скрыта. Обновите страницу, чтобы снова её увидеть.</p>;
  if (status === "accepted") return <p style={{ margin: 0, fontWeight: 700, color: "#2f5a3a" }}>✓ Клиент выбрал вас и оплатил — детали в «Выездах».</p>;
  return (
    <form
      className="card"
      style={{ background: "#ffffff", border: "1.5px solid #c9962f" }}
      onSubmit={async (e) => {
        e.preventDefault();
        setMsg(null);
        const r = await api<{ error?: string; id?: string }>(`/api/bather/requests/${requestId}/offer`, "POST", { price, includes: includes.split(/[\n.;]+/).map((x) => x.trim()).filter((x) => x.length >= 2).slice(0, 10), message });
        if (!r.ok) return setMsg({ ok: false, text: ERR[r.data.error ?? ""] ?? "Не удалось отправить." });
        setMine({ id: r.data.id ?? offerId, status: "pending" });
        setMsg({ ok: true, text: "Предложение отправлено клиенту" });
        router.refresh();
      }}
      aria-label="Ваше предложение"
    >
      <HydrationGate>
        <h2>Ваше предложение</h2>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "10px" }}>
          <span className="tag" style={{ color: "#5a4a3c" }}>
            ЦЕНА ЗА ВСЁ, С ВЫЕЗДОМ
          </span>
          <button type="button" aria-label="Цена: меньше" style={step} onClick={() => setPrice((p) => Math.max(500, p - 500))}>
            −
          </button>
          <strong style={{ minWidth: "110px", textAlign: "center", fontSize: "24px" }} data-testid="offer-price">
            {rubR(price)}
          </strong>
          <button type="button" aria-label="Цена: больше" style={step} onClick={() => setPrice((p) => Math.min(100_000, p + 500))}>
            +
          </button>
          <span className="muted" style={{ fontSize: "14px" }}>
            Вы получите {rubR(net)} — минус 10 % комиссии сервиса
          </span>
        </div>
        <label className="f">
          ЧТО ВХОДИТ
          <textarea aria-label="Что входит" rows={3} value={includes} maxLength={600} onChange={(e) => setIncludes(e.target.value)} style={{ padding: "10px 12px", borderRadius: "12px", border: "1.5px solid #e6e0d6", font: "500 14px var(--font-manrope)", letterSpacing: 0 }} placeholder="3 часа, вся компания. Классическое парение каждому. Свои веники дуб + берёза." />
        </label>
        <label className="f">
          СООБЩЕНИЕ КЛИЕНТУ
          <textarea aria-label="Сообщение клиенту" rows={2} value={message} maxLength={1000} onChange={(e) => setMessage(e.target.value)} style={{ padding: "10px 12px", borderRadius: "12px", border: "1.5px solid #e6e0d6", font: "500 14px var(--font-manrope)", letterSpacing: 0 }} placeholder="Приеду, когда баня прогреется." />
        </label>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
          <button type="submit" className="pbtn">
            {offerId ? `Обновить предложение · ${rubR(price)}` : `Отправить предложение · ${rubR(price)}`}
          </button>
          <button
            type="button"
            className="pbtn line"
            disabled={!offerId}
            onClick={async () => {
              const r = await api<{ threadId?: string }>(`/api/bather/requests/${requestId}/chat`, "POST");
              if (r.ok && r.data.threadId) router.push(`/master/chats?t=${r.data.threadId}`);
            }}
          >
            Задать вопрос клиенту
          </button>
          {offerId && status === "pending" ? (
            <button
              type="button"
              className="pbtn line"
              style={{ borderColor: "#e6e0d6" }}
              onClick={async () => {
                const r = await api(`/api/bather/offers/${offerId}`, "DELETE");
                if (r.ok) setMine({ id: offerId, status: "withdrawn" });
                router.refresh();
              }}
            >
              Отозвать предложение
            </button>
          ) : (
            <button type="button" className="pbtn line" style={{ borderColor: "#e6e0d6" }} onClick={() => setHidden(true)}>
              Не интересно
            </button>
          )}
        </div>
        {msg && (
          <span role={msg.ok ? "status" : "alert"} data-testid="offer-message" style={{ fontWeight: 700, color: msg.ok ? "#2f5a3a" : "#8a2c2c" }}>
            {msg.text}
          </span>
        )}
      </HydrationGate>
    </form>
  );
}
