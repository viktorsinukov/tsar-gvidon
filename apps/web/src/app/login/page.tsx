import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { currentSession } from "@/server/session";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = { title: "Вход" };
export const dynamic = "force-dynamic";

export default async function LoginPage() {
  if (await currentSession()) redirect("/account");
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-6 py-12">
      <h1 className="font-display mb-2 text-3xl text-navy">Вход</h1>
      <p className="mb-8 text-ink/70">Один вход для клиентов и партнёров — по номеру телефона.</p>
      <LoginForm />
    </main>
  );
}
