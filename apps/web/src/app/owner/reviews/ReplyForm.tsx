"use client";

import { HydrationGate } from "@/components/HydrationGate";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/components/ui";

/** «Ответить» под отзывом: ответ виден всем в карточке бани, изменить его нельзя. */
export function ReplyForm({ reviewId }: { reviewId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} style={{ alignSelf: "flex-start", border: 0, padding: 0, background: "transparent", textDecoration: "underline", font: "800 14px var(--font-manrope)", color: "#15263b", cursor: "pointer" }}>
        Ответить
      </button>
    );
  return (
    <form
      style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const r = await api(`/api/reviews/${reviewId}/reply`, "POST", { text });
        setBusy(false);
        if (r.ok) router.refresh();
      }}
    >
      <HydrationGate>
        <textarea aria-label="Ответ на отзыв" value={text} maxLength={1000} rows={2} onChange={(e) => setText(e.target.value)} placeholder="Спасибо за отзыв!" style={{ flex: "1 1 300px", padding: "10px 12px", borderRadius: "12px", border: "1.5px solid #e6e0d6", font: "500 14px var(--font-manrope)", color: "#15263b", resize: "vertical" }} />
        <button type="submit" className="pbtn dark" disabled={busy || text.trim().length < 2}>
          Отправить ответ
        </button>
      </HydrationGate>
    </form>
  );
}
