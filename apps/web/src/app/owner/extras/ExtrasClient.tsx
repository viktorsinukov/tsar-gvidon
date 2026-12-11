"use client";

import { HydrationGate } from "@/components/HydrationGate";
import { useCallback, useEffect, useState } from "react";
import { EXTRA_CATEGORIES, type ExtraCategory } from "@gvidon/shared";
import { api, Button, Field, Input, Notice, NumberInput, Select } from "@/components/ui";

interface Extra {
  id: string;
  category: ExtraCategory;
  title: string;
  price: number;
  active: boolean;
}

export function ExtrasClient() {
  const [extras, setExtras] = useState<Extra[]>([]);
  const [category, setCategory] = useState<ExtraCategory>("brooms");
  const [title, setTitle] = useState("");
  const [price, setPrice] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await api<{ extras: Extra[] }>("/api/owner/extras", "GET");
    if (r.ok) setExtras(r.data.extras);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  async function add() {
    setError(null);
    const r = await api("/api/owner/extras", "POST", { category, title, price: price ?? 0 });
    if (!r.ok) return setError("Название — от 2 символов, цена — до 100 000 ₽.");
    setTitle("");
    setPrice(null);
    await load();
  }

  return (
    <div className="flex flex-col gap-6">
      <form
        className="grid gap-3 rounded-xl bg-paper p-4 md:grid-cols-4"
        onSubmit={(e) => {
          e.preventDefault();
          void add();
        }}
      >
        <HydrationGate>
          <Field label="Категория">
            <Select value={category} onChange={(e) => setCategory(e.target.value as ExtraCategory)}>
              {Object.entries(EXTRA_CATEGORIES).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Название допа">
            <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} />
          </Field>
          <Field label="Цена, ₽">
            <NumberInput value={price} onChange={setPrice} />
          </Field>
          <Button type="submit" className="self-end">
            Добавить доп
          </Button>
        </HydrationGate>
      </form>
      {error && (
        <Notice kind="error" testId="form-error">
          {error}
        </Notice>
      )}
      <ul className="flex flex-col gap-2" data-testid="extras-list">
        {extras.map((x) => (
          <li key={x.id} className="flex flex-wrap items-center gap-3 rounded-lg border border-navy/10 px-3 py-2 text-sm">
            <span className="rounded bg-paper px-2 py-0.5 text-xs">{EXTRA_CATEGORIES[x.category]}</span>
            <span className={x.active ? "" : "text-ink/70 line-through"}>{x.title}</span>
            <span className="font-medium">{x.price.toLocaleString("ru-RU")} ₽</span>
            <span className="ml-auto flex gap-3">
              <button type="button" className="btn text-navy underline" onClick={() => void api(`/api/owner/extras/${x.id}`, "PATCH", { active: !x.active }).then(load)}>
                {x.active ? "Скрыть" : "Показать"}
              </button>
              <button type="button" className="btn text-red-800 underline" onClick={() => void api(`/api/owner/extras/${x.id}`, "DELETE").then(load)}>
                Удалить
              </button>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
