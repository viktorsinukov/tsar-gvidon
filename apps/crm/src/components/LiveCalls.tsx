"use client";

import { useEffect, useState } from "react";

type Live = { id: string; status: string; who: string; contactId: string | null };

/** Плашка «Звонит…»: опрос раз в 5 секунд, ссылка на карточку, если контакт известен. */
export function LiveCalls() {
  const [calls, setCalls] = useState<Live[]>([]);
  useEffect(() => {
    let stop = false;
    const tick = async () => {
      const r = await fetch("/api/telephony/live", { cache: "no-store" }).catch(() => null);
      const d = r?.ok ? ((await r.json()) as { calls: Live[] }) : { calls: [] };
      if (!stop) setCalls(d.calls);
    };
    void tick();
    const t = setInterval(tick, 5_000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, []);
  if (calls.length === 0) return null;
  return (
    <div className="live" role="status" data-testid="live-calls">
      {calls.map((c) => (
        <span key={c.id}>
          📞 {c.status === "answered" ? "На линии" : "Звонит"}:{" "}
          {c.contactId ? <a href={`/contacts/${c.contactId}`}>{c.who}</a> : c.who}
        </span>
      ))}
    </div>
  );
}
