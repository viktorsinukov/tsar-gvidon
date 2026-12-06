"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, Button } from "@/components/ui";

function useAction() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const run = async (url: string, body: unknown) => {
    setBusy(true);
    await api(url, "POST", body);
    setBusy(false);
    router.refresh();
  };
  return { busy, run };
}

export function TariffActions({ code, current, brandRequested }: { code: "start" | "priority" | "brand"; current: string; brandRequested: boolean }) {
  const { busy, run } = useAction();
  if (code === current) return <p className="mt-auto text-sm font-medium text-emerald-800">Ваш тариф</p>;
  if (code === "brand") {
    return brandRequested ? (
      <p className="mt-auto text-sm text-ink/70">Заявка отправлена — менеджер свяжется с вами.</p>
    ) : (
      <Button variant="secondary" className="mt-auto" disabled={busy} onClick={() => void run("/api/owner/tariff", { action: "request_brand" })}>
        Оставить заявку
      </Button>
    );
  }
  if (current === "brand") return null;
  return (
    <Button className="mt-auto" disabled={busy} onClick={() => void run("/api/owner/tariff", { action: "switch", tariff: code })}>
      Перейти на «{code === "priority" ? "Приоритет" : "Старт"}»
    </Button>
  );
}

export function ServiceToggle({ code, active, title }: { code: string; active: boolean; title: string }) {
  const { busy, run } = useAction();
  return (
    <Button variant={active ? "secondary" : "primary"} disabled={busy} aria-label={`${active ? "Отключить" : "Подключить"}: ${title}`} onClick={() => void run("/api/owner/services", { code, active: !active })}>
      {active ? "Отключить" : "Подключить"}
    </Button>
  );
}

export function BoostButton({ bathId, title, extend }: { bathId: string; title: string; extend: boolean }) {
  const { busy, run } = useAction();
  return (
    <Button disabled={busy} aria-label={`Поднять: ${title}`} onClick={() => void run("/api/owner/boost", { bathId })}>
      {extend ? "Продлить на 7 дней" : "Поднять"}
    </Button>
  );
}
