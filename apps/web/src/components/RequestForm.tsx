"use client";

import { HydrationGate } from "@/components/HydrationGate";
import Link from "next/link";
import { useState } from "react";
import { api, Button, Field, Input, Notice, Textarea } from "@/components/ui";

/** Заявка на сертификат или корпоратив: имя, телефон, детали, согласие на обработку данных. */
export function RequestForm({ kind }: { kind: "certificate" | "corporate" }) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [city, setCity] = useState("");
  const [eventDate, setEventDate] = useState("");
  const [guests, setGuests] = useState("");
  const [comment, setComment] = useState("");
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState<"idle" | "sent" | "error" | "too_many" | "phone">("idle");

  if (state === "sent") {
    return (
      <Notice kind="success" testId="request-sent">
        Заявка принята. Мы перезвоним в рабочее время (9:00–23:00 по Москве), обычно в течение дня.
      </Notice>
    );
  }

  return (
    <form
      className="flex flex-col gap-4 rounded-2xl bg-white p-6"
      data-testid="request-form"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const n = Number(guests);
        const r = await api<{ error?: string; fields?: string[] }>("/api/requests", "POST", {
          kind,
          name,
          phone,
          ...(city.trim() ? { city } : {}),
          ...(eventDate.trim() ? { eventDate } : {}),
          ...(kind === "corporate" && Number.isInteger(n) && n > 0 ? { guests: n } : {}),
          ...(comment.trim() ? { comment } : {}),
          consent,
        });
        setBusy(false);
        if (r.ok) return setState("sent");
        if (r.status === 429) return setState("too_many");
        if (r.data.fields?.includes("phone")) return setState("phone");
        setState("error");
      }}
    >
      <HydrationGate>
        <Field label="Как к вам обращаться">
          <Input value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={80} autoComplete="name" />
        </Field>
        <Field label="Телефон">
          <Input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} required placeholder="+7 900 000-00-00" autoComplete="tel" />
        </Field>
        <Field label="Город">
          <Input value={city} onChange={(e) => setCity(e.target.value)} maxLength={80} />
        </Field>
        <Field label={kind === "corporate" ? "Дата мероприятия" : "К какой дате нужен сертификат"}>
          <Input value={eventDate} onChange={(e) => setEventDate(e.target.value)} maxLength={40} placeholder="например, 25 декабря" />
        </Field>
        {kind === "corporate" && (
          <Field label="Сколько гостей">
            <Input type="number" inputMode="numeric" min={1} max={500} value={guests} onChange={(e) => setGuests(e.target.value)} />
          </Field>
        )}
        <Field label={kind === "corporate" ? "Пожелания" : "На какую сумму или какую баню"}>
          <Textarea value={comment} onChange={(e) => setComment(e.target.value)} maxLength={1000} rows={3} />
        </Field>
        <label className="flex items-start gap-2 text-sm text-ink/80">
          <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} required className="mt-1" />
          <span>
            Даю согласие на{" "}
            <Link href="/legal/consent" className="underline">
              обработку персональных данных
            </Link>{" "}
            — чтобы со мной связались по заявке.
          </span>
        </label>
        {state === "phone" && <Notice kind="error">Проверьте номер телефона.</Notice>}
        {state === "too_many" && <Notice kind="error">Слишком много заявок с этого устройства. Попробуйте через час.</Notice>}
        {state === "error" && <Notice kind="error">Не удалось отправить заявку. Проверьте поля и попробуйте ещё раз.</Notice>}
        <Button type="submit" disabled={busy || !consent}>
          Отправить заявку
        </Button>
      </HydrationGate>
    </form>
  );
}
