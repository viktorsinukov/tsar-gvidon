"use client";

import { HydrationGate } from "@/components/HydrationGate";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { CITIES } from "@gvidon/shared";
import { api, Button, Field, Input, Notice, NumberInput } from "@/components/ui";

export function ProfileForm({ city: city0, radiusKm: r0 }: { city: string; radiusKm: number }) {
  const router = useRouter();
  const [city, setCity] = useState(city0);
  const [radiusKm, setRadius] = useState<number | null>(r0);
  const [msg, setMsg] = useState<{ kind: "error" | "success"; text: string } | null>(null);
  return (
    <form
      className="flex flex-wrap items-end gap-3"
      onSubmit={async (e) => {
        e.preventDefault();
        const r = await api<{ error?: string }>("/api/driver/profile", "PATCH", { city, radiusKm: radiusKm ?? undefined });
        setMsg(r.ok ? { kind: "success", text: "Сохранено." } : { kind: "error", text: r.data.error === "unknown_city" ? "Не нашли такой город." : "Не удалось сохранить." });
        router.refresh();
      }}
    >
      <HydrationGate>
        <Field label="Город базы">
          <Input value={city} onChange={(e) => setCity(e.target.value)} list="profile-cities" maxLength={80} />
        </Field>
        <datalist id="profile-cities">
          {CITIES.map((c) => (
            <option key={`${c.name}-${c.region}`} value={c.name} />
          ))}
        </datalist>
        <Field label="Радиус, км">
          <NumberInput value={radiusKm} onChange={setRadius} min={5} max={500} />
        </Field>
        <Button type="submit">Сохранить</Button>
        {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}
      </HydrationGate>
    </form>
  );
}
