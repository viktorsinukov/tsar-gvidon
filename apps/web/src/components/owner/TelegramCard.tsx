"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, Button, Notice } from "@/components/ui";

/** Уведомления в Telegram: одноразовая ссылка на бота, статус, отключение. */
export function TelegramCard({ linked, enabled, endpoint = "/api/owner/telegram", staff = false }: { linked: boolean; enabled: boolean; endpoint?: string; staff?: boolean }) {
  const router = useRouter();
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!enabled) return null;
  return (
    <section id="telegram" className="mt-8 flex flex-col gap-3 rounded-2xl border border-navy/10 bg-white p-5" data-testid="telegram-card">
      <h2 className="text-lg font-semibold text-navy">{staff ? "Напоминания в Telegram" : "Уведомления в Telegram"}</h2>
      {linked ? (
        <>
          <p className="text-sm" data-testid="telegram-status">
            {staff
              ? "Подключено: в Telegram приходят задачи CRM (за 15 минут и просроченные) и новые обращения в поддержку."
              : "Подключено: заявки приходят в Telegram, подтверждать можно кнопкой. Команда /busy — отметить баню занятой."}
          </p>
          <Button
            variant="secondary"
            className="self-start"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              await api(endpoint, "DELETE");
              setBusy(false);
              router.refresh();
            }}
          >
            Отключить
          </Button>
        </>
      ) : (
        <>
          <p className="text-sm text-ink/70">
            {staff
              ? "Напоминания о задачах CRM и новые обращения в поддержку будут приходить в Telegram — не пропустите звонок и вопрос клиента."
              : "Заявки будут приходить в Telegram с кнопками «Подтвердить» и «Отклонить» — успеете ответить за 10 минут, даже если не у компьютера."}
          </p>
          {url ? (
            <a href={url} target="_blank" rel="noopener noreferrer" className="btn inline-flex w-fit items-center rounded-full bg-navy px-5 text-paper" data-testid="telegram-link">
              Открыть бота и нажать «Start»
            </a>
          ) : (
            <Button
              className="self-start"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError(null);
                const r = await api<{ url?: string }>(endpoint, "POST");
                setBusy(false);
                if (r.ok && r.data.url) setUrl(r.data.url);
                else setError("Не удалось получить ссылку.");
              }}
            >
              Подключить Telegram
            </Button>
          )}
          {url && <p className="text-xs text-ink/70">Ссылка одноразовая и действует 15 минут. После нажатия «Start» обновите страницу.</p>}
        </>
      )}
      {error && <Notice kind="error">{error}</Notice>}
    </section>
  );
}
