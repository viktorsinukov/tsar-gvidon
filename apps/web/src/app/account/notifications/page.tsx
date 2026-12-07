import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@gvidon/db";
import { currentSession } from "@/server/session";
import { NotifyForm } from "./NotifyForm";

export const metadata: Metadata = { title: "Уведомления" };
export const dynamic = "force-dynamic";

export default async function NotificationsPage() {
  const s = await currentSession();
  if (!s) redirect("/login?next=/account/notifications");
  const u = await prisma.user.findUniqueOrThrow({ where: { id: s.userId }, select: { notifyOff: true, telegram: { select: { userId: true } } } });
  const roles = new Set(s.roles);
  return (
    <main className="mx-auto max-w-2xl px-6 py-10">
      <Link href="/account" className="text-sm text-navy underline">
        ← Профиль
      </Link>
      <h1 className="font-display mb-2 mt-2 text-3xl text-navy">Уведомления</h1>
      <p className="mb-6 text-sm text-ink/70">
        Выберите, о чём и как вам сообщать. Коды входа и подписи актов, срывы, штрафы и блокировки приходят всегда — от них отписаться нельзя.
      </p>
      <NotifyForm off={u.notifyOff} owner={roles.has("owner")} telegramLinked={!!u.telegram} />
    </main>
  );
}
