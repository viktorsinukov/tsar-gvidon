"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, Button, Input } from "@/components/ui";

export function ReplyForm({ reviewId }: { reviewId: string }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="flex flex-wrap gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const r = await api(`/api/reviews/${reviewId}/reply`, "POST", { text });
        setBusy(false);
        if (r.ok) router.refresh();
      }}
    >
      <Input aria-label="Ответ на отзыв" value={text} maxLength={1000} onChange={(e) => setText(e.target.value)} className="min-w-0 flex-1" placeholder="Спасибо за отзыв!" />
      <Button type="submit" disabled={busy || text.trim().length < 2}>
        Ответить
      </Button>
    </form>
  );
}
