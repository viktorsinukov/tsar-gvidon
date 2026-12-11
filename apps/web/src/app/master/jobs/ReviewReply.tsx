"use client";

import { HydrationGate } from "@/components/HydrationGate";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/components/ui";

/** Ответ мастера на отзыв — виден клиентам в профиле мастера. */
export function ReviewReply({ id }: { id: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} style={{ alignSelf: "flex-start", border: 0, padding: 0, background: "transparent", textDecoration: "underline", font: "800 14px var(--font-manrope)", color: "#15263b", cursor: "pointer" }}>
        Ответить
      </button>
    );
  return (
    <form
      style={{ display: "flex", gap: "8px" }}
      onSubmit={async (e) => {
        e.preventDefault();
        const r = await api(`/api/bather/reviews/${id}/reply`, "POST", { text });
        if (r.ok) router.refresh();
      }}
    >
      <HydrationGate>
        <input aria-label="Ответ на отзыв" value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} style={{ flex: 1, minHeight: "44px", padding: "0 12px", borderRadius: "12px", border: "1.5px solid #e6e0d6" }} />
        <button type="submit" className="pbtn dark" disabled={text.trim().length < 2}>
          Отправить ответ
        </button>
      </HydrationGate>
    </form>
  );
}
