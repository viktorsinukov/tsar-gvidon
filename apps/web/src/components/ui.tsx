import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";

export const STATUS_LABELS: Record<string, string> = {
  draft: "Черновик",
  moderation: "На модерации",
  published: "Опубликована",
  rejected: "Отклонена",
  hidden: "Скрыта",
};

const STATUS_COLORS: Record<string, string> = {
  draft: "bg-navy/10 text-navy",
  moderation: "bg-amber-100 text-amber-900",
  published: "bg-emerald-100 text-emerald-900",
  rejected: "bg-red-100 text-red-900",
  hidden: "bg-gray-200 text-gray-700",
};

export function StatusBadge({ status }: { status: string }) {
  return (
    <span className={`inline-flex rounded-full px-3 py-1 text-xs font-medium ${STATUS_COLORS[status] ?? ""}`} data-testid="bath-status">
      {STATUS_LABELS[status] ?? status}
    </span>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-1">
      <span className="text-sm font-medium">{label}</span>
      {children}
      {hint && <span className="text-xs text-ink/70">{hint}</span>}
    </label>
  );
}

const inputCls = "btn w-full rounded-xl border border-navy/20 bg-white px-3";

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`${inputCls} ${props.className ?? ""}`} />;
}

export function NumberInput({ value, onChange, ...rest }: Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange"> & { value: number | null; onChange: (v: number | null) => void }) {
  return (
    <input
      {...rest}
      inputMode="numeric"
      value={value ?? ""}
      onChange={(e) => {
        const digits = e.target.value.replace(/\D/g, "").slice(0, 9);
        onChange(digits === "" ? null : Number(digits));
      }}
      className={`${inputCls} ${rest.className ?? ""}`}
    />
  );
}

export function Select(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={`${inputCls} ${props.className ?? ""}`} />;
}

export function Textarea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={`w-full rounded-xl border border-navy/20 bg-white px-3 py-2 ${props.className ?? ""}`} />;
}

export function Button({ variant = "primary", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "danger" }) {
  const v =
    variant === "primary"
      ? "bg-navy text-paper"
      : variant === "danger"
        ? "border border-red-300 text-red-800 bg-white"
        : "border border-navy/30 text-navy bg-white";
  return <button type="button" {...props} className={`btn rounded-full px-5 font-medium disabled:opacity-60 ${v} ${props.className ?? ""}`} />;
}

export function Notice({ kind = "info", children, testId }: { kind?: "info" | "error" | "success" | "warning"; children: ReactNode; testId?: string }) {
  const c = { info: "bg-paper text-ink", error: "bg-red-50 text-red-800", success: "bg-emerald-50 text-emerald-900", warning: "bg-amber-50 text-amber-900" }[kind];
  return (
    <div role={kind === "error" ? "alert" : "status"} data-testid={testId} className={`rounded-lg px-3 py-2 text-sm ${c}`}>
      {children}
    </div>
  );
}

export async function api<T = Record<string, unknown>>(url: string, method: string, body?: unknown): Promise<{ ok: boolean; status: number; data: T }> {
  const res = await fetch(url, {
    method,
    headers: body === undefined ? {} : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as T;
  return { ok: res.ok, status: res.status, data };
}
