import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { otpauthUri } from "@gvidon/shared/server";
import { adminNetworkAllowed, ensurePendingSecret, staffState } from "@/server/staff";
import { CodeForm } from "../CodeForm";

export const metadata: Metadata = { title: "Настройка входа в админку" };
export const dynamic = "force-dynamic";

export default async function SetupPage() {
  if (!adminNetworkAllowed(await headers())) notFound();
  const st = await staffState();
  if (st.kind === "anonymous") redirect("/login");
  if (st.kind === "not_staff") notFound();
  if (st.kind !== "needs_setup") redirect("/admin/2fa");
  const secret = await ensurePendingSecret(st.session.userId);
  if (!secret) redirect("/admin/2fa");
  const grouped = secret.match(/.{1,4}/g)?.join(" ") ?? secret;
  const uri = otpauthUri(secret, `staff-${st.session.userId.slice(0, 8)}`);

  return (
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col justify-center px-6 py-12">
      <h1 className="font-display mb-2 text-3xl text-navy">Второй фактор для админки</h1>
      <ol className="mb-6 list-decimal space-y-2 pl-5 text-ink/80">
        <li>Установите приложение-аутентификатор (Яндекс Ключ, Google Authenticator и т. п.).</li>
        <li>
          Добавьте аккаунт вручную и введите ключ:
          <code className="mt-2 block select-all rounded-lg bg-paper px-3 py-2 font-mono text-lg tracking-wider" data-testid="totp-secret">
            {grouped}
          </code>
          <a href={uri} className="mt-1 inline-block text-sm text-navy underline">
            или откройте ссылку на телефоне
          </a>
        </li>
        <li>Введите 6 цифр, которые покажет приложение.</li>
      </ol>
      <p className="mb-6 rounded-lg bg-paper px-3 py-2 text-sm text-ink/70">
        Ключ показывается только до подтверждения. Никому его не пересылайте.
      </p>
      <CodeForm endpoint="/api/admin/2fa/confirm" submitLabel="Подтвердить" />
    </main>
  );
}
