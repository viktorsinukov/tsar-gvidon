import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DEMO_ACCOUNTS, demoAdminTotp, demoMode, recentSms } from "@/server/demo";

export const metadata: Metadata = { title: "Демо-режим" };
export const dynamic = "force-dynamic";

/** Демо-показ сайта: тестовые аккаунты, SMS-коды (никуда не отправляются) и код 2FA администратора. */
export default async function DemoPage() {
  if (!demoMode()) notFound();
  const [sms, totp] = await Promise.all([recentSms(), demoAdminTotp()]);
  return (
    <main className="mx-auto max-w-3xl px-6 py-10">
      <h1 className="font-display mb-2 text-3xl text-navy">Демо-режим</h1>
      <p className="mb-6 text-ink/70">
        Это ваша личная копия сайта с выдуманными данными. SMS никуда не отправляются — коды появляются ниже. Страница обновляется по кнопке браузера.
      </p>

      <h2 className="mb-2 text-xl font-semibold text-navy">Тестовые аккаунты</h2>
      <p className="mb-3 text-sm text-ink/70">
        На странице{" "}
        <Link href="/login" className="underline">
          входа
        </Link>{" "}
        введите номер, нажмите «Получить код» и возьмите код в списке SMS ниже. Можно войти и с любым другим номером — это будет новый клиент.
      </p>
      <ul className="mb-8 flex flex-col gap-2" data-testid="demo-accounts">
        {DEMO_ACCOUNTS.map((a) => (
          <li key={a.phone} className="rounded-xl bg-white p-3 text-sm">
            <b className="font-mono">+7 {a.phone.replace(/(\d{3})(\d{3})(\d{2})(\d{2})/, "$1 $2-$3-$4")}</b> — {a.role}
            <span className="block text-ink/60">{a.hint}</span>
          </li>
        ))}
      </ul>

      <h2 className="mb-2 text-xl font-semibold text-navy">Код 2FA администратора</h2>
      <p className="mb-8 rounded-xl bg-white p-3 text-sm" data-testid="demo-totp">
        {totp ? (
          <>
            <b className="font-mono text-lg">{totp}</b> — меняется каждые 30 секунд; после входа как администратор откройте{" "}
            <Link href="/admin" className="underline">
              админку
            </Link>
            .
          </>
        ) : (
          "Администратор ещё не создан."
        )}
      </p>

      <h2 className="mb-2 text-xl font-semibold text-navy">Последние SMS</h2>
      {sms.length === 0 ? (
        <p className="text-sm text-ink/60">Пока пусто.</p>
      ) : (
        <ul className="flex flex-col gap-2" data-testid="demo-sms">
          {sms.map((m, i) => (
            <li key={i} className="rounded-xl bg-white p-3 text-sm">
              <span className="font-mono text-ink/60">{m.phone}</span> · {new Date(m.at).toLocaleTimeString("ru-RU", { timeZone: "Europe/Moscow" })}
              <span className="block">{m.text}</span>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
