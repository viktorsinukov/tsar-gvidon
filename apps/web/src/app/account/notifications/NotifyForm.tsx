"use client";

import { HydrationGate } from "@/components/HydrationGate";
import { useState } from "react";
import { NOTIFY_CHANNELS, NOTIFY_EVENTS, missesNewOrders, notifyKey, type NotifyChannel, type NotifyEvent } from "@gvidon/shared";
import { api, Button, Notice } from "@/components/ui";

/** Матрица «событие × канал». Для клиентов скрыты события владельцев. */
export function NotifyForm({ off: initial, owner, telegramLinked }: { off: string[]; owner: boolean; telegramLinked: boolean }) {
  const [off, setOff] = useState<string[]>(initial);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const events = (Object.keys(NOTIFY_EVENTS) as NotifyEvent[]).filter((e) => owner || (e !== "new_order" && e !== "trips"));

  const toggle = (k: string, on: boolean) => setOff((prev) => (on ? prev.filter((x) => x !== k) : [...prev, k]));

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setMsg(null);
        const r = await api("/api/me/notifications", "PUT", { off });
        setBusy(false);
        setMsg(r.ok ? { kind: "success", text: "Сохранено." } : { kind: "error", text: "Не удалось сохранить." });
      }}
    >
      <HydrationGate>
        {events.map((e) => (
          <fieldset key={e} className="rounded-2xl bg-white p-4" data-testid={`notify-${e}`}>
            <legend className="font-semibold text-navy">{NOTIFY_EVENTS[e].title}</legend>
            {NOTIFY_EVENTS[e].hint && <p className="mb-2 text-xs text-ink/70">{NOTIFY_EVENTS[e].hint}</p>}
            <div className="flex flex-wrap gap-4 text-sm">
              {(NOTIFY_EVENTS[e].channels as readonly NotifyChannel[]).map((c) => {
                const k = notifyKey(e, c);
                return (
                  <label key={k} className="flex items-center gap-2">
                    <input type="checkbox" className="size-5" checked={!off.includes(k)} onChange={(ev) => toggle(k, ev.target.checked)} aria-label={`${NOTIFY_EVENTS[e].title}: ${NOTIFY_CHANNELS[c]}`} />
                    {NOTIFY_CHANNELS[c]}
                    {c === "telegram" && !telegramLinked && <span className="text-xs text-ink/70">(не подключён)</span>}
                  </label>
                );
              })}
            </div>
          </fieldset>
        ))}
        {owner && missesNewOrders(off) && (
          <Notice kind="warning" testId="notify-warning">
            Все уведомления о новых заявках выключены — можно не успеть подтвердить за 10 минут, а это срыв со штрафом.
          </Notice>
        )}
        {msg && (
          <Notice kind={msg.kind} testId="notify-message">
            {msg.text}
          </Notice>
        )}
        <Button type="submit" disabled={busy} className="self-start">
          Сохранить настройки
        </Button>
      </HydrationGate>
    </form>
  );
}
