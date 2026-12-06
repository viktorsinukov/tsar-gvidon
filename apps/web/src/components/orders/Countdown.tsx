"use client";

import { useEffect, useState } from "react";

/** Обратный отсчёт до срока подтверждения (10 минут). */
export function Countdown({ until, label }: { until: string; label: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const left = Math.max(0, Math.floor((new Date(until).getTime() - now) / 1000));
  const mm = String(Math.floor(left / 60)).padStart(2, "0");
  const ss = String(left % 60).padStart(2, "0");
  return (
    <span data-testid="countdown" suppressHydrationWarning className={`font-mono ${left < 120 ? "text-red-700" : ""}`}>
      {label} {mm}:{ss}
    </span>
  );
}
