"use client";

import { HydrationGate } from "@/components/HydrationGate";
import { useCallback, useEffect, useRef, useState } from "react";

interface Msg {
  id: string;
  text: string;
  mine: boolean;
  system: boolean;
  filtered: boolean;
}
export interface ThreadView {
  id: string;
  title: string;
  sub: string;
  head: string;
  note: string;
}

/** Раздел «Чаты» кабинета (прототипы 5.9, 7.3, 10.x): список слева, переписка справа. Обновляется раз в 4 секунды. */
export function ChatsView({ threads, initial, base }: { threads: ThreadView[]; initial: string | null; base: string }) {
  const [cur, setCur] = useState<string | null>(initial ?? threads[0]?.id ?? null);
  const [items, setItems] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const t = threads.find((x) => x.id === cur) ?? null;

  const load = useCallback(async () => {
    if (!cur) return;
    const r = await fetch(`/api/chats/${cur}/messages`, { cache: "no-store" });
    if (r.ok) setItems(((await r.json()) as { items: Msg[] }).items);
  }, [cur]);

  useEffect(() => {
    setItems([]);
    void load();
    const i = setInterval(() => void load(), 4000);
    return () => clearInterval(i);
  }, [load]);

  useEffect(() => {
    box.current?.scrollTo({ top: box.current.scrollHeight });
  }, [items.length]);

  async function send() {
    if (!cur || !text.trim()) return;
    setBusy(true);
    setNote(null);
    const r = await fetch(`/api/chats/${cur}/messages`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text }) });
    setBusy(false);
    if (!r.ok) return setNote(r.status === 429 ? "Слишком часто. Подождите минуту." : "Не удалось отправить.");
    if (((await r.json()) as { filtered?: boolean }).filtered) setNote("Номер скрыт: обмен контактами до доставки запрещён правилами платформы.");
    setText("");
    await load();
  }

  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: "16px", alignItems: "stretch" }}>
      <nav className="card" style={{ flex: "1 1 280px", maxWidth: "420px", minWidth: 0, padding: "10px", gap: "4px" }} aria-label="Чаты" data-testid="chat-threads">
        {threads.map((x) => {
          const on = x.id === cur;
          return (
            <a
              key={x.id}
              href={`${base}?t=${x.id}`}
              onClick={(e) => {
                e.preventDefault();
                setCur(x.id);
                window.history.replaceState(null, "", `${base}?t=${x.id}`);
              }}
              aria-current={on ? "true" : undefined}
              style={{ display: "flex", flexDirection: "column", gap: "2px", padding: "10px 12px", borderRadius: "12px", background: on ? "#ffffff" : "transparent", border: `1.5px solid ${on ? "#c9962f" : "transparent"}`, textDecoration: "none" }}
            >
              <strong style={{ fontSize: "16px" }}>{x.title}</strong>
              <span style={{ fontSize: "14px", color: "#5a4a3c", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{x.sub}</span>
            </a>
          );
        })}
      </nav>
      <section className="card" style={{ flex: "3 1 420px", minWidth: 0, minHeight: "480px" }} aria-label="Переписка">
        {t ? (
          <>
            <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "8px", paddingBottom: "10px", borderBottom: "1px solid #e6e0d6" }}>
              <strong style={{ fontSize: "16px" }} data-testid="chat-head">
                {t.head}
              </strong>
              {t.note && <span className="pill">{t.note}</span>}
            </div>
            <div ref={box} style={{ flex: 1, minHeight: "280px", maxHeight: "60vh", overflowY: "auto", display: "flex", flexDirection: "column", gap: "10px", padding: "6px 0" }} data-testid="chat-messages">
              {items.map((m) =>
                m.system ? (
                  <span key={m.id} className="sys" style={{ background: "#ffffff", color: "#5a4a3c" }}>
                    {m.text}
                  </span>
                ) : (
                  <span key={m.id} className={`bubble ${m.mine ? "out" : "in"}`}>
                    {m.text}
                  </span>
                ),
              )}
              {note && (
                <span className="sys" style={{ background: "#fbebeb", color: "#8a2c2c" }} data-testid="chat-note">
                  {note}
                </span>
              )}
            </div>
            <form
              style={{ display: "flex", gap: "8px" }}
              onSubmit={(e) => {
                e.preventDefault();
                void send();
              }}
            >
              <HydrationGate>
                <input aria-label="Сообщение" value={text} maxLength={2000} onChange={(e) => setText(e.target.value)} placeholder="Сообщение" style={{ flex: 1, minWidth: 0, minHeight: "48px", padding: "0 14px", borderRadius: "12px", border: "1.5px solid #e6e0d6", background: "#ffffff", font: "500 16px var(--font-manrope)", color: "#15263b" }} />
                <button type="submit" disabled={busy} className="pbtn dark" style={{ minHeight: "48px" }}>
                  Отправить
                </button>
              </HydrationGate>
            </form>
          </>
        ) : (
          <p className="muted">Чатов пока нет — они появятся с первым заказом.</p>
        )}
      </section>
    </div>
  );
}
