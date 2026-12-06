"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, Button } from "@/components/ui";

export function ReviewToggle({ id, hidden }: { id: string; hidden: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      variant={hidden ? "secondary" : "danger"}
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await api(`/api/admin/reviews/${id}`, "POST", { status: hidden ? "published" : "hidden" });
        setBusy(false);
        router.refresh();
      }}
    >
      {hidden ? "Вернуть" : "Скрыть"}
    </Button>
  );
}
