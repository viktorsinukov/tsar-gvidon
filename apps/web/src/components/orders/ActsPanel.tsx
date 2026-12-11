"use client";

import { HydrationGate } from "@/components/HydrationGate";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, Button, Field, Input, Notice, Select, Textarea } from "@/components/ui";
import type { ActView } from "@/server/acts";

const STAGE: Record<string, string> = { handover: "Акт выдачи", return: "Сдача клиентом", pickup: "Акт забора" };
const CONDITION: Record<string, string> = { clean: "Чисто", dirty: "Нужна уборка", damaged: "Есть повреждения" };
const DECISION: Record<string, string> = { agree: "Без замечаний", cleaning: "Удержать за уборку", damage: "Повреждения — нужен разбор" };
const ERR: Record<string, string> = {
  need_photos: "Добавьте минимум 2 фото.",
  cooldown: "Код уже отправлен — повторно через минуту.",
  invalid_code: "Неверный код.",
  expired: "Код устарел — попросите отправить новый.",
  too_many_attempts: "Слишком много попыток — попросите отправить новый код.",
  wrong_status: "Статус заказа уже изменился.",
  forbidden: "Действие недоступно.",
};

interface Props {
  orderId: string;
  as: "client" | "owner" | "driver";
  status: string;
  /** Что этот пользователь может делать с актами: везёт ли он доставку или забор. */
  rights: { transit: boolean; handover: boolean; pickup: boolean };
  kit: { item: string; label: string }[];
  acts: ActView[];
}

export function ActsPanel({ orderId, as, status, rights, kit, acts }: Props) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const act = (stage: string) => acts.find((a) => a.stage === stage);
  const handover = act("handover");
  const ret = act("return");
  const pickup = act("pickup");

  async function run(fn: () => Promise<{ ok: boolean; data: { error?: string } }>) {
    setBusy(true);
    setError(null);
    const r = await fn();
    setBusy(false);
    if (!r.ok) return setError(ERR[r.data.error ?? ""] ?? "Не получилось.");
    router.refresh();
  }

  const showHandoverForm = rights.handover && (!handover || (handover.mine && handover.status === "draft" && !handover.codeSent));
  const showReturnForm = as === "client" && status === "at_client" && (!ret || ret.status === "draft");
  const showPickupForm = rights.pickup && (!pickup || (pickup.mine && pickup.status === "draft" && !pickup.codeSent));

  return (
    <section className="flex flex-col gap-4" data-testid="acts">
      {rights.transit && !handover && (
        <Button className="self-start" disabled={busy} onClick={() => void run(() => api(`/api/orders/${orderId}/transit`, "POST"))}>
          Выехал к клиенту
        </Button>
      )}

      {acts
        .filter((a) => !(a.mine && a.status === "draft" && !a.codeSent))
        .map((a) => (
          <ActCard key={a.id} a={a} as={as} busy={busy} onSign={(code) => run(() => api(`/api/acts/${a.id}/sign`, "POST", { code }))} onDispute={(reason) => run(() => api(`/api/acts/${a.id}/dispute`, "POST", { reason }))} onResend={() => run(() => api(`/api/acts/${a.id}/request-signature`, "POST"))} />
        ))}

      {showHandoverForm && <ActForm orderId={orderId} stage="handover" kit={kit} existing={handover} onDone={() => router.refresh()} />}
      {showReturnForm && <ActForm orderId={orderId} stage="return" kit={[]} existing={ret} onDone={() => router.refresh()} />}
      {showPickupForm && <ActForm orderId={orderId} stage="pickup" kit={[]} existing={pickup} onDone={() => router.refresh()} />}

      {error && (
        <Notice kind="error" testId="act-error">
          {error}
        </Notice>
      )}
    </section>
  );
}

function ActCard({ a, as, busy, onSign, onDispute, onResend }: { a: ActView; as: string; busy: boolean; onSign: (code: string) => void; onDispute: (reason: string) => void; onResend: () => void }) {
  const [code, setCode] = useState("");
  const [disputing, setDisputing] = useState(false);
  const [reason, setReason] = useState("");
  const waitingMe = as === "client" && a.status === "draft" && a.codeSent && a.stage !== "return";
  const status = a.status === "signed" ? (a.autoAccepted ? "принят автоматически" : "подписан") : a.status === "disputed" ? "оспорен" : a.codeSent ? "ждёт подписи клиента" : "черновик";
  return (
    <article className="flex flex-col gap-3 rounded-2xl border border-navy/10 bg-white p-4" data-testid={`act-${a.stage}`}>
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-semibold text-navy">{STAGE[a.stage]}</h3>
        <span className="rounded-full bg-paper px-2 py-0.5 text-xs" data-testid="act-status">
          {status}
        </span>
      </div>
      <div className="flex flex-wrap gap-2">
        {a.photos.map((p, i) => (
          // eslint-disable-next-line @next/next/no-img-element -- фото акта отдаёт API только сторонам заказа
          <img key={p} src={`${p}?w=320`} alt={`${STAGE[a.stage]}, фото ${i + 1}`} loading="lazy" decoding="async" className="h-24 w-32 rounded-lg object-cover" />
        ))}
      </div>
      {a.kit.length > 0 && <p className="text-sm">Комплект: {a.kit.map((k) => `${k.label} ${k.ok ? "✓" : "✗"}`).join(", ")}</p>}
      {a.condition && <p className="text-sm">Состояние: {CONDITION[a.condition]}</p>}
      {a.decision && <p className="text-sm">Решение по залогу: {DECISION[a.decision]}</p>}
      {a.notes && <p className="whitespace-pre-line text-sm text-ink/80">{a.notes}</p>}

      {waitingMe && (
        <div className="flex flex-col gap-3 rounded-xl bg-amber-50 p-3">
          <p className="text-sm">Проверьте фото и отметки. Если согласны — введите код из SMS.</p>
          <div className="flex flex-wrap items-end gap-2">
            <div className="w-40">
              <Field label="Код подписи">
                <Input value={code} inputMode="numeric" maxLength={6} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
              </Field>
            </div>
            <Button disabled={busy || code.length !== 6} onClick={() => onSign(code)}>
              Подписать акт
            </Button>
            {a.stage === "pickup" && (
              <Button variant="danger" onClick={() => setDisputing(true)}>
                Не согласен
              </Button>
            )}
          </div>
          {disputing && (
            <div className="flex flex-wrap items-end gap-2">
              <div className="min-w-64 flex-1">
                <Field label="Что не так">
                  <Input value={reason} maxLength={1000} onChange={(e) => setReason(e.target.value)} />
                </Field>
              </div>
              <Button variant="danger" disabled={busy || reason.trim().length < 5} onClick={() => onDispute(reason)}>
                Оспорить акт
              </Button>
            </div>
          )}
        </div>
      )}
      {as !== "client" && a.mine && a.status === "draft" && a.codeSent && (
        <Button variant="secondary" className="self-start" disabled={busy} onClick={onResend}>
          Отправить код ещё раз
        </Button>
      )}
    </article>
  );
}

function ActForm({ orderId, stage, kit, existing, onDone }: { orderId: string; stage: "handover" | "return" | "pickup"; kit: { item: string; label: string }[]; existing: ActView | undefined; onDone: () => void }) {
  const [actId, setActId] = useState<string | null>(existing?.id ?? null);
  const [kitOk, setKitOk] = useState<Record<string, boolean>>(Object.fromEntries((existing?.kit ?? kit.map((k) => ({ ...k, ok: true }))).map((k) => [k.item, k.ok])));
  const [condition, setCondition] = useState(existing?.condition ?? "clean");
  const [decision, setDecision] = useState(existing?.decision ?? "agree");
  const [notes, setNotes] = useState(existing?.notes ?? "");
  const [photos, setPhotos] = useState<string[]>(existing?.photos ?? []);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function ensureDraft(): Promise<string | null> {
    const r = await api<{ id?: string; error?: string }>(`/api/orders/${orderId}/acts`, "POST", {
      stage,
      checks: stage === "handover" ? { kit: kitOk } : { condition },
      notes,
      decision: stage === "pickup" ? decision : null,
    });
    if (!r.ok || !r.data.id) {
      setError(ERR[r.data.error ?? ""] ?? "Не удалось сохранить акт.");
      return null;
    }
    setActId(r.data.id);
    return r.data.id;
  }

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true);
    setError(null);
    const id = actId ?? (await ensureDraft());
    if (id) {
      for (const f of Array.from(files)) {
        const fd = new FormData();
        fd.set("kind", "act_photo");
        fd.set("actId", id);
        fd.set("file", f);
        const r = await fetch("/api/media", { method: "POST", body: fd });
        if (!r.ok) {
          setError("Не удалось загрузить фото (JPEG, PNG или WebP до 10 МБ).");
          break;
        }
        const data = (await r.json()) as { url: string };
        setPhotos((p) => [...p, data.url]);
      }
    }
    setBusy(false);
  }

  async function submit() {
    setBusy(true);
    setError(null);
    const id = await ensureDraft();
    if (!id) return setBusy(false);
    const r = await api<{ error?: string }>(stage === "return" ? `/api/acts/${id}/submit` : `/api/acts/${id}/request-signature`, "POST");
    setBusy(false);
    if (!r.ok) return setError(ERR[r.data.error ?? ""] ?? "Не получилось.");
    onDone();
  }

  return (
    <form
      className="flex flex-col gap-4 rounded-2xl border-2 border-navy/20 bg-white p-4"
      data-testid={`act-form-${stage}`}
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <HydrationGate>
        <h3 className="font-semibold text-navy">{stage === "handover" ? "Акт выдачи" : stage === "return" ? "Сдать баню" : "Акт забора"}</h3>
        {stage === "handover" && kit.length > 0 && (
          <fieldset className="flex flex-wrap gap-4 text-sm">
            <legend className="mb-1 text-sm font-medium">Комплект на месте</legend>
            {kit.map((k) => (
              <label key={k.item} className="flex items-center gap-2">
                <input type="checkbox" checked={kitOk[k.item] ?? false} onChange={(e) => setKitOk({ ...kitOk, [k.item]: e.target.checked })} className="size-4" />
                {k.label}
              </label>
            ))}
          </fieldset>
        )}
        {stage === "return" && (
          <fieldset className="flex flex-wrap gap-4 text-sm">
            <legend className="mb-1 text-sm font-medium">Состояние бани</legend>
            {Object.entries(CONDITION).map(([k, v]) => (
              <label key={k} className="flex items-center gap-2">
                <input type="radio" name="condition" checked={condition === k} onChange={() => setCondition(k)} className="size-4" />
                {v}
              </label>
            ))}
          </fieldset>
        )}
        {stage === "pickup" && (
          <Field label="Решение по залогу">
            <Select value={decision} onChange={(e) => setDecision(e.target.value)}>
              {Object.entries(DECISION).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field label="Замечания">
          <Textarea rows={3} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
        <div className="flex flex-wrap gap-2" data-testid={`act-photos-${stage}`}>
          {photos.map((p, i) => (
            // eslint-disable-next-line @next/next/no-img-element -- фото акта отдаёт API только сторонам заказа
            <img key={p} src={`${p}?w=320`} alt={`фото ${i + 1}`} loading="lazy" decoding="async" className="h-20 w-28 rounded-lg object-cover" />
          ))}
        </div>
        <label className="btn inline-flex w-fit cursor-pointer items-center rounded-full border border-navy/30 px-5 text-navy">
          {busy ? "Загрузка…" : "+ Фото"}
          <input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" multiple className="sr-only" disabled={busy} onChange={(e) => void upload(e.target.files)} aria-label={`Фото: ${stage}`} />
        </label>
        {error && <Notice kind="error">{error}</Notice>}
        <Button type="submit" disabled={busy} className="self-start">
          {stage === "return" ? "Сдать баню" : "Отправить клиенту на подпись"}
        </Button>
      </HydrationGate>
    </form>
  );
}
