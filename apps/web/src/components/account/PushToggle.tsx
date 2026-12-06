"use client";

import { useEffect, useState } from "react";
import { api, Button, Notice } from "@/components/ui";

type State = "unsupported" | "denied" | "off" | "on" | "loading";

function keyBytes(b64: string): Uint8Array {
  const s = atob(b64.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((b64.length + 3) % 4));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}

/** Пуш-уведомления в этом браузере: заявки, подтверждения, сообщения. Работает и для установленного «приложения». */
export function PushToggle({ publicKey }: { publicKey: string | null }) {
  const [state, setState] = useState<State>("loading");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!publicKey || !("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return setState("unsupported");
    if (Notification.permission === "denied") return setState("denied");
    void navigator.serviceWorker
      .getRegistration("/")
      .then((r) => r?.pushManager.getSubscription())
      .then((s) => setState(s ? "on" : "off"))
      .catch(() => setState("off"));
  }, [publicKey]);

  async function enable() {
    setError(null);
    setState("loading");
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") return setState(permission === "denied" ? "denied" : "off");
      const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
      await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey!) as BufferSource });
      const r = await api("/api/push/subscribe", "POST", sub.toJSON());
      if (!r.ok) throw new Error("save");
      setState("on");
    } catch {
      setError("Не удалось включить уведомления в этом браузере.");
      setState("off");
    }
  }

  async function disable() {
    setState("loading");
    const reg = await navigator.serviceWorker.getRegistration("/");
    const sub = await reg?.pushManager.getSubscription();
    if (sub) {
      await api("/api/push/subscribe", "DELETE", { endpoint: sub.endpoint });
      await sub.unsubscribe();
    }
    setState("off");
  }

  if (state === "unsupported") return null;
  return (
    <section className="mt-4 flex flex-col gap-2 rounded-2xl bg-paper p-5" data-testid="push-toggle">
      <h2 className="text-lg font-semibold text-navy">Уведомления в браузере</h2>
      <p className="text-sm text-ink/70">Новые заявки, подтверждения и сообщения — даже когда сайт закрыт. На телефоне добавьте сайт на экран «Домой», чтобы он работал как приложение.</p>
      {state === "denied" ? (
        <p className="text-sm text-amber-900">Уведомления запрещены в настройках браузера для этого сайта.</p>
      ) : state === "on" ? (
        <Button variant="secondary" className="self-start" onClick={() => void disable()}>
          Выключить уведомления
        </Button>
      ) : (
        <Button className="self-start" disabled={state === "loading"} onClick={() => void enable()}>
          Включить уведомления
        </Button>
      )}
      {error && <Notice kind="error">{error}</Notice>}
    </section>
  );
}
