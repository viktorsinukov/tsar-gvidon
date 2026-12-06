"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

const LABELS: Record<string, string> = {
  client: "Клиент",
  owner: "Владелец бани",
  driver: "Водитель",
  bather: "Банщик",
};

export function RolePanel({ roles, activeRole }: { roles: string[]; activeRole: string }) {
  const router = useRouter();
  const [active, setActive] = useState(activeRole);
  const [busy, setBusy] = useState(false);

  async function switchRole(role: string) {
    setBusy(true);
    const res = await fetch("/api/me/role", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ role }),
    });
    setBusy(false);
    if (res.ok) {
      setActive(role);
      router.refresh();
    }
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/login");
    router.refresh();
  }

  return (
    <section className="flex flex-col gap-6">
      <div>
        <h2 className="mb-3 text-lg font-semibold">Роль</h2>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Активная роль">
          {roles.map((r) => (
            <button
              key={r}
              type="button"
              role="radio"
              aria-checked={active === r}
              disabled={busy}
              onClick={() => void switchRole(r)}
              className={`btn rounded-full border px-5 ${active === r ? "border-navy bg-navy text-paper" : "border-navy/30 bg-white text-navy"}`}
            >
              {LABELS[r] ?? r}
            </button>
          ))}
        </div>
        <p className="mt-3 text-sm text-ink/60" data-testid="active-role">
          Сейчас: {LABELS[active] ?? active}
        </p>
      </div>
      <button type="button" onClick={() => void logout()} className="btn self-start rounded-full border border-navy/30 px-5 text-navy">
        Выйти
      </button>
    </section>
  );
}
