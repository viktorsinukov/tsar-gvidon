"use client";

import { HydrationGate } from "@/components/HydrationGate";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, Button, Field, Input, Notice } from "@/components/ui";

export interface IcalBath {
  id: string;
  title: string;
  exportUrl: string;
  importUrl: string | null;
  syncedAt: string | null;
  note: string | null;
}

/** Синхронизация календарей: ссылка на нашу ленту и подключение внешнего календаря (Авито, Google, Яндекс). */
export function IcalPanel({ baths }: { baths: IcalBath[] }) {
  return (
    <section className="mt-10 flex flex-col gap-4" data-testid="ical-panel">
      <h2 className="text-xl font-semibold text-navy">Синхронизация с другими календарями</h2>
      <p className="text-sm text-ink/70">
        Сдаёте баню и на Авито? Добавьте нашу ссылку в календарь Авито (или Google, Яндекс), а ссылку на их календарь — сюда. Занятость будет обновляться автоматически каждые 15 минут, и двойных броней не будет.
      </p>
      {baths.map((b) => (
        <BathIcal key={b.id} bath={b} />
      ))}
    </section>
  );
}

function BathIcal({ bath }: { bath: IcalBath }) {
  const router = useRouter();
  const [url, setUrl] = useState(bath.importUrl ?? "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "error" | "success"; text: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const result = (r: { ok: boolean; data: { imported?: number; conflicts?: number; error?: string } }) => {
    if (!r.ok || r.data.error) {
      const e = r.data.error ?? "";
      return setMsg({ kind: "error", text: e === "bad_url" ? "Нужна ссылка https:// на календарь (.ics)." : e === "not_ical" ? "Это не файл календаря .ics." : `Не удалось загрузить календарь${e ? ` (${e})` : ""}.` });
    }
    setMsg({ kind: "success", text: `Загружено периодов занятости: ${r.data.imported ?? 0}${r.data.conflicts ? `, пересекаются с бронями на сайте: ${r.data.conflicts}` : ""}.` });
    router.refresh();
  };

  return (
    <article className="flex flex-col gap-3 rounded-2xl border border-navy/10 bg-white p-4" data-testid="ical-bath">
      <h3 className="font-semibold text-navy">{bath.title}</h3>
      <div className="flex flex-col gap-1 text-sm">
        <span className="font-medium">Наша ссылка для Авито, Google, Яндекс</span>
        <div className="flex flex-wrap items-center gap-2">
          <code className="max-w-full overflow-x-auto rounded bg-paper px-2 py-1 text-xs" data-testid="ical-export">
            {bath.exportUrl}
          </code>
          <button
            type="button"
            className="btn rounded-full border border-navy/30 px-3 text-navy"
            onClick={async () => {
              await navigator.clipboard.writeText(bath.exportUrl).catch(() => undefined);
              setCopied(true);
            }}
          >
            {copied ? "Скопировано" : "Копировать"}
          </button>
        </div>
        <span className="text-xs text-ink/70">Ссылка секретная: в ленте только занятость, без данных клиентов.</span>
      </div>
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setMsg(null);
          const r = await api<{ imported?: number; conflicts?: number; error?: string }>(`/api/owner/baths/${bath.id}/ical`, "PUT", { url: url.trim() || null });
          setBusy(false);
          if (!url.trim() && r.ok) {
            setMsg({ kind: "success", text: "Внешний календарь отключён." });
            return router.refresh();
          }
          result(r);
        }}
      >
        <HydrationGate>
          <div className="min-w-64 flex-1">
            <Field label="Ссылка на внешний календарь (.ics)">
              <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" maxLength={2000} />
            </Field>
          </div>
          <Button type="submit" disabled={busy}>
            {url.trim() ? "Подключить" : "Сохранить"}
          </Button>
        </HydrationGate>
      </form>
      <label className="flex flex-wrap items-center gap-2 text-sm">
        <span>Или загрузите файл .ics:</span>
        <input
          type="file"
          accept=".ics,text/calendar"
          aria-label={`Файл календаря для «${bath.title}»`}
          disabled={busy}
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            setBusy(true);
            setMsg(null);
            const fd = new FormData();
            fd.set("file", f);
            const res = await fetch(`/api/owner/baths/${bath.id}/ical/import`, { method: "POST", body: fd });
            const data = (await res.json().catch(() => ({}))) as { imported?: number; conflicts?: number; error?: string };
            setBusy(false);
            result({ ok: res.ok, data });
          }}
        />
      </label>
      {bath.syncedAt && <p className="text-xs text-ink/70">Последняя синхронизация: {new Date(bath.syncedAt).toLocaleString("ru-RU", { timeZone: "Europe/Moscow" })}</p>}
      {bath.note && <Notice kind="error">{bath.note}</Notice>}
      {msg && (
        <Notice kind={msg.kind} testId="ical-message">
          {msg.text}
        </Notice>
      )}
    </article>
  );
}
