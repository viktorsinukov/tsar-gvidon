"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, Button } from "@/components/ui";

export function BuildRegistry({ periodIndex }: { periodIndex: number }) {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <span className="flex items-center gap-3">
      <Button
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          const r = await api<{ created?: number; skipped?: number; error?: string }>("/api/admin/payouts", "POST", { periodIndex });
          setBusy(false);
          setMsg(r.ok ? `Создано выплат: ${r.data.created}, перенесено долгов: ${r.data.skipped}` : "Не удалось сформировать реестр");
          router.refresh();
        }}
      >
        Сформировать реестр
      </Button>
      {msg && <span data-testid="registry-message">{msg}</span>}
    </span>
  );
}

export function MarkPaid({ id }: { id: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      variant="secondary"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await api(`/api/admin/payouts/${id}/paid`, "POST");
        setBusy(false);
        router.refresh();
      }}
    >
      Отметить выплаченной
    </Button>
  );
}
