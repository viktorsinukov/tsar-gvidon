import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { adminNetworkAllowed, staffState } from "@/server/staff";
import { CodeForm } from "./CodeForm";

export const metadata: Metadata = { title: "Вход в админку" };
export const dynamic = "force-dynamic";

export default async function SecondFactorPage() {
  if (!adminNetworkAllowed(await headers())) notFound();
  const st = await staffState();
  if (st.kind === "anonymous") redirect("/login");
  if (st.kind === "not_staff") notFound();
  if (st.kind === "needs_setup") redirect("/admin/2fa/setup");
  if (st.kind === "ok") redirect("/admin");
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-6 py-12">
      <h1 className="font-display mb-2 text-3xl text-navy">Подтвердите вход</h1>
      <p className="mb-8 text-ink/70">Введите 6 цифр из приложения-аутентификатора.</p>
      <CodeForm endpoint="/api/admin/2fa/verify" submitLabel="Войти в админку" />
    </main>
  );
}
