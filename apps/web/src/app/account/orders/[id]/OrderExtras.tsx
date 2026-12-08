"use client";

import { useState } from "react";
import { api } from "@/components/ui";

/** «Видеоинструкция → Смотреть»: видео бани открывается в день доставки. */
export function VideoButton({ url, open }: { url: string | null; open: boolean }) {
  const [show, setShow] = useState(false);
  if (!url) return <span className="muted" style={{ fontSize: "12px" }}>Владелец ещё не загрузил видео.</span>;
  return show ? (
    <video src={url} controls autoPlay style={{ width: "100%", maxWidth: "240px", aspectRatio: "9 / 16", borderRadius: "12px", background: "#15263b" }} data-testid="order-video" />
  ) : (
    <button type="button" className="pbtn line" disabled={!open} onClick={() => setShow(true)} style={{ minHeight: "44px" }}>
      Смотреть
    </button>
  );
}

/** «Продлить» и «Добавить допы к заказу»: просьба владельцу в чат заказа — он подтвердит и пересчитает. */
export function AskOwner({ orderId, label, text, enabled, testId }: { orderId: string; label: string; text: string; enabled: boolean; testId: string }) {
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState(false);
  return (
    <>
      <button
        type="button"
        disabled={!enabled || sent}
        className="pbtn line"
        style={{ minHeight: "44px", width: "100%" }}
        data-testid={testId}
        onClick={async () => {
          const r = await api(`/api/orders/${orderId}/messages`, "POST", { text });
          setErr(!r.ok);
          setSent(r.ok);
        }}
      >
        {sent ? "✓ Попросили владельца в чате" : label}
      </button>
      {err && <span style={{ fontSize: "12px", color: "#8a2c2c" }}>Не получилось — напишите в чат.</span>}
    </>
  );
}
