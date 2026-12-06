"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Notice } from "@/components/ui";

/** Загрузка документов водителя или машины: по одному полю на тип документа. */
export function DocUpload({ types, docs, vehicleId = null, locked = false }: { types: Record<string, string>; docs: { id: string; docType: string; url: string }[]; vehicleId?: string | null; locked?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function upload(docType: string, file: File | undefined) {
    if (!file) return;
    setBusy(docType);
    setError(null);
    const fd = new FormData();
    fd.set("kind", "document");
    fd.set("docType", docType);
    if (vehicleId) fd.set("vehicleId", vehicleId);
    fd.set("file", file);
    const r = await fetch("/api/media", { method: "POST", body: fd });
    setBusy(null);
    if (!r.ok) return setError("Не удалось загрузить файл (JPEG, PNG или WebP до 10 МБ, не больше 3 на документ).");
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-2">
      <ul className="grid gap-2 sm:grid-cols-2">
        {Object.entries(types).map(([type, label]) => {
          const mine = docs.filter((d) => d.docType === type);
          return (
            <li key={type} className="flex items-center gap-3 rounded-xl border border-navy/10 bg-white p-3 text-sm" data-testid={`doc-${type}`}>
              <span className="flex-1">
                {label} {mine.length > 0 ? <span className="text-green-800">✓ загружено</span> : <span className="text-ink/50">— нет</span>}
              </span>
              {mine.slice(0, 1).map((d) => (
                // eslint-disable-next-line @next/next/no-img-element -- документ отдаёт API только владельцу и модератору
                <img key={d.id} src={d.url} alt={label} className="h-10 w-14 rounded object-cover" />
              ))}
              {!locked && (
                <label className="btn inline-flex cursor-pointer items-center rounded-full border border-navy/30 px-3 text-navy">
                  {busy === type ? "…" : mine.length ? "Ещё" : "Загрузить"}
                  <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={busy !== null} aria-label={label} onChange={(e) => void upload(type, e.target.files?.[0])} />
                </label>
              )}
            </li>
          );
        })}
      </ul>
      {error && <Notice kind="error">{error}</Notice>}
    </div>
  );
}
