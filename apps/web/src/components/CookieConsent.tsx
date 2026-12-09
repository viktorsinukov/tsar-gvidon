"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

const COOKIE = "gv_consent";

function readConsent(): "essential" | "analytics" | null {
  const m = document.cookie.match(/(?:^|; )gv_consent=(essential|analytics)/);
  return (m?.[1] as "essential" | "analytics" | undefined) ?? null;
}

declare global {
  interface Window {
    ym?: ((...args: unknown[]) => void) & { a?: unknown[][]; l?: number };
  }
}

/** Яндекс Метрика загружается только после согласия на аналитику (152-ФЗ). Вебвизор выключен. */
function loadMetrika(id: string, nonce: string) {
  if (window.ym || !/^\d{5,12}$/.test(id)) return;
  const stub = ((...args: unknown[]) => {
    (stub.a ??= []).push(args);
  }) as NonNullable<Window["ym"]>;
  stub.l = Date.now();
  window.ym = stub;
  const s = document.createElement("script");
  s.async = true;
  s.src = "https://mc.yandex.ru/metrika/tag.js";
  if (nonce) s.nonce = nonce;
  document.head.appendChild(s);
  window.ym(Number(id), "init", { clickmap: true, trackLinks: true, accurateTrackBounce: true, webvisor: false });
}

/**
 * Выбор посетителя известен уже на сервере (cookie gv_consent) — плашка приходит в первом HTML,
 * а не вставляется после загрузки: страница не «прыгает» вниз (CLS).
 */
export function CookieConsent({ metrikaId, nonce, initial }: { metrikaId: string; nonce: string; initial?: "essential" | "analytics" | null }) {
  const [choice, setChoice] = useState<"essential" | "analytics" | null | undefined>(initial);

  useEffect(() => {
    setChoice(readConsent());
  }, []);

  useEffect(() => {
    if (choice === "analytics" && metrikaId) loadMetrika(metrikaId, nonce);
  }, [choice, metrikaId, nonce]);

  function save(v: "essential" | "analytics") {
    const secure = location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `${COOKIE}=${v}; Path=/; Max-Age=${60 * 60 * 24 * 365}; SameSite=Lax${secure}`;
    setChoice(v);
  }

  if (choice !== null) return null;
  return (
    <div role="region" aria-label="Настройки cookies" className="border-b border-navy/10 bg-white px-4 py-2 text-sm sm:py-3" data-testid="cookie-banner">
      <div className="mx-auto flex max-w-[1240px] flex-wrap items-center gap-x-3 gap-y-2">
        <p className="min-w-0 flex-1 leading-5">
          {/* На телефоне — короче: плашка занимает две строки вместо пяти */}
          <span className="sm:hidden">Cookies: необходимые — всегда, Метрика — с вашего согласия. </span>
          <span className="hidden sm:inline">Мы используем необходимые cookies для работы сайта и — с вашего согласия — Яндекс Метрику, чтобы делать сайт удобнее. </span>
          <Link href="/legal/cookies" className="text-navy underline">
            Подробнее
          </Link>
        </p>
        <div className="flex w-full gap-2 sm:w-auto">
          <button type="button" onClick={() => save("analytics")} className="btn flex-1 whitespace-nowrap rounded-full bg-navy px-3 text-paper sm:flex-none sm:px-5">
            Разрешить аналитику
          </button>
          <button type="button" onClick={() => save("essential")} className="btn flex-1 whitespace-nowrap rounded-full border border-navy/30 px-3 text-navy sm:flex-none sm:px-5">
            Только необходимые
          </button>
        </div>
      </div>
    </div>
  );
}
