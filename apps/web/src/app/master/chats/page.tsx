import type { Metadata } from "next";
import { requireBather } from "@/server/bathers";
import { threadsFor } from "@/server/chats";
import { ChatsView } from "@/components/chat/ChatsView";

export const metadata: Metadata = { title: "Чаты банщика" };

/** Чаты банщика: клиенты по заявкам и поддержка. Контакты — только за 3 часа до визита. */
export default async function MasterChats({ searchParams }: { searchParams: Promise<{ t?: string; support?: string }> }) {
  const b = await requireBather();
  if (!b) return null;
  const sp = await searchParams;
  const threads = await threadsFor(b.session.userId, "bather");
  const support = threads.find((t) => t.title.startsWith("Поддержка"))?.id ?? null;
  return (
    <>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "12px" }}>
        <h1 className="ch">Чаты</h1>
        <span style={{ fontSize: "14px", color: "#5a4a3c" }}>Контакты клиента — только за 3 часа до визита</span>
      </div>
      <ChatsView threads={threads} initial={sp.support ? support : sp.t && threads.some((x) => x.id === sp.t) ? sp.t : null} base="/master/chats" />
    </>
  );
}
