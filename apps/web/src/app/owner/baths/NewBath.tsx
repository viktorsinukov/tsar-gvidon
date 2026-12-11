"use client";

import { HydrationGate } from "@/components/HydrationGate";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { BATH_TYPES, type BathTypeCode } from "@gvidon/shared";
import { api, Button, Field, Input, Notice, Select } from "@/components/ui";

export function NewBath({ defaultOpen = false }: { defaultOpen?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(defaultOpen);
  const [title, setTitle] = useState("");
  const [type, setType] = useState<BathTypeCode>("barrel");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function create() {
    setBusy(true);
    setError(null);
    const r = await api<{ id?: string; error?: string }>("/api/owner/baths", "POST", { title, type });
    setBusy(false);
    if (!r.ok || !r.data.id) return setError(r.data.error === "too_many_drafts" ? "Слишком много черновиков." : "Название — от 3 до 80 символов.");
    router.push(`/owner/baths/${r.data.id}`);
  }

  if (!open)
    return (
      <button type="button" className="pbtn" onClick={() => setOpen(true)}>
        + Добавить баню
      </button>
    );
  return (
    <form
      className="flex w-full flex-wrap items-end gap-3 rounded-xl bg-paper p-4"
      onSubmit={(e) => {
        e.preventDefault();
        void create();
      }}
    >
      <HydrationGate>
        <div className="min-w-56 flex-1">
          <Field label="Название бани">
            <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} required />
          </Field>
        </div>
        <div className="min-w-44">
          <Field label="Тип">
            <Select value={type} onChange={(e) => setType(e.target.value as BathTypeCode)}>
              {Object.entries(BATH_TYPES).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Button type="submit" disabled={busy}>
          Создать черновик
        </Button>
        <Button variant="secondary" onClick={() => setOpen(false)}>
          Отмена
        </Button>
        {error && (
          <div className="w-full">
            <Notice kind="error" testId="form-error">
              {error}
            </Notice>
          </div>
        )}
      </HydrationGate>
    </form>
  );
}
