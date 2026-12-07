import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { threadsFor } from "@/server/chats";
import { currentSession } from "@/server/session";
import { ChatsView } from "@/components/chat/ChatsView";

export const metadata: Metadata = { title: "Чаты" };
export const dynamic = "force-dynamic";

/** Прототип «7.3 Чаты»: владельцы бань, банщики и поддержка. Вся переписка идёт через платформу. */
export default async function ClientChats({ searchParams }: { searchParams: Promise<{ t?: string; support?: string }> }) {
  const s = await currentSession();
  if (!s) redirect("/login?next=/account/chats");
  const sp = await searchParams;
  const threads = await threadsFor(s.userId, "client");
  const support = threads.find((t) => t.title.startsWith("Поддержка"))?.id ?? null;
  const initial = sp.support ? support : sp.t && threads.some((x) => x.id === sp.t) ? sp.t : null;
  return (
    <>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "12px" }}>
        <h1 className="ch">Чаты</h1>
        <span style={{ fontSize: "14px", color: "#5a4a3c" }}>Телефоны и оплата — только через «Царь Гвидон»</span>
      </div>
      <ChatsView threads={threads} initial={initial} base="/account/chats" />
    </>
  );
}
