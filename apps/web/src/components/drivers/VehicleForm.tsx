"use client";

import { HydrationGate } from "@/components/HydrationGate";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, Button, Field, Input, Notice, NumberInput, Select } from "@/components/ui";

export function VehicleForm() {
  const router = useRouter();
  const [kind, setKind] = useState<"car" | "trailer">("car");
  const [brand, setBrand] = useState("");
  const [model, setModel] = useState("");
  const [year, setYear] = useState<number | null>(null);
  const [plate, setPlate] = useState("");
  const [color, setColor] = useState("");
  const [vin, setVin] = useState("");
  const [towbar, setTowbar] = useState(true);
  const [socket, setSocket] = useState(true);
  const [maxTrailerKg, setMax] = useState<number | null>(null);
  const [drive, setDrive] = useState("");
  const [osagoUntil, setOsago] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError(null);
    if (!year) return setError("Укажите год выпуска.");
    setBusy(true);
    const r = await api<{ error?: string }>("/api/driver/vehicles", "POST", {
      kind,
      brand,
      model,
      year,
      plate: plate.replace(/\s/g, ""),
      color,
      vin,
      towbar,
      socket,
      maxTrailerKg: kind === "car" ? maxTrailerKg : null,
      drive: kind === "car" && drive ? drive : null,
      osagoUntil: kind === "car" && osagoUntil ? osagoUntil : null,
    });
    setBusy(false);
    if (!r.ok) {
      const msg: Record<string, string> = { invalid_vin: "VIN — 17 символов, латиница и цифры без I, O, Q.", too_many: "Можно добавить не больше 5 машин и прицепов.", validation_failed: "Проверьте поля: госномер — буквы и цифры без пробелов." };
      return setError(msg[r.data.error ?? ""] ?? "Не удалось сохранить.");
    }
    setBrand("");
    setModel("");
    setPlate("");
    setVin("");
    router.refresh();
  }

  return (
    <form
      className="grid gap-3 rounded-2xl border-2 border-navy/20 bg-white p-4 sm:grid-cols-2"
      data-testid="vehicle-form"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <HydrationGate>
        <Field label="Тип">
          <Select value={kind} onChange={(e) => setKind(e.target.value as "car" | "trailer")}>
            <option value="car">Машина</option>
            <option value="trailer">Прицеп</option>
          </Select>
        </Field>
        <Field label="Марка">
          <Input value={brand} onChange={(e) => setBrand(e.target.value)} maxLength={40} required />
        </Field>
        <Field label="Модель">
          <Input value={model} onChange={(e) => setModel(e.target.value)} maxLength={40} required />
        </Field>
        <Field label="Год выпуска">
          <NumberInput value={year} onChange={setYear} min={1980} max={2100} required />
        </Field>
        <Field label="Госномер" hint="Например, А123ВС77">
          <Input value={plate} onChange={(e) => setPlate(e.target.value.toUpperCase())} maxLength={12} required />
        </Field>
        <Field label="Цвет">
          <Input value={color} onChange={(e) => setColor(e.target.value)} maxLength={30} />
        </Field>
        <Field label="VIN" hint="Хранится зашифрованным">
          <Input value={vin} onChange={(e) => setVin(e.target.value.toUpperCase())} maxLength={25} />
        </Field>
        {kind === "car" && (
          <>
            <Field label="Допустимая масса прицепа, кг">
              <NumberInput value={maxTrailerKg} onChange={setMax} min={100} max={10000} />
            </Field>
            <Field label="Привод">
              <Select value={drive} onChange={(e) => setDrive(e.target.value)}>
                <option value="">—</option>
                <option value="fwd">Передний</option>
                <option value="rwd">Задний</option>
                <option value="awd">Полный</option>
              </Select>
            </Field>
            <Field label="ОСАГО действует до">
              <Input type="date" value={osagoUntil} onChange={(e) => setOsago(e.target.value)} />
            </Field>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" className="size-5" checked={towbar} onChange={(e) => setTowbar(e.target.checked)} />
              Фаркоп
            </label>
          </>
        )}
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" className="size-5" checked={socket} onChange={(e) => setSocket(e.target.checked)} />
          Розетка прицепа
        </label>
        {error && (
          <div className="sm:col-span-2">
            <Notice kind="error" testId="form-error">
              {error}
            </Notice>
          </div>
        )}
        <Button type="submit" disabled={busy} className="self-start">
          Добавить
        </Button>
      </HydrationGate>
    </form>
  );
}

export function OsagoForm({ vehicleId }: { vehicleId: string }) {
  const router = useRouter();
  const [date, setDate] = useState("");
  const [err, setErr] = useState(false);
  return (
    <form
      className="flex items-center gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        const r = await api(`/api/driver/vehicles/${vehicleId}`, "PATCH", { osagoUntil: date });
        setErr(!r.ok);
        if (r.ok) router.refresh();
      }}
    >
      <HydrationGate>
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Новый срок ОСАГО" className="btn rounded-xl border border-navy/20 px-2" />
        <button type="submit" disabled={!date} className="btn rounded-full border border-navy/30 px-3 text-navy">
          Обновить
        </button>
        {err && <span className="text-red-800">Дата должна быть в будущем.</span>}
      </HydrationGate>
    </form>
  );
}
