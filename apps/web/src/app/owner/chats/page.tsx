import type { Metadata } from "next";
import { requireOwner } from "@/server/owner";
import { threadsFor } from "@/server/chats";
import { ChatsView } from "@/components/chat/ChatsView";

export const metadata: Metadata = { title: "Чаты" };

/** Прототип «5.9 Чаты»: клиенты по заказам и поддержка. Вся переписка идёт через платформу. */
export default async function OwnerChats({ searchParams }: { searchParams: Promise<{ t?: string }> }) {
  const owner = await requireOwner();
  if (!owner) return null;
  const threads = await threadsFor(owner.session.userId, "owner");
  const sp = await searchParams;
  return (
    <>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "12px" }}>
        <h1 className="ch">Чаты</h1>
        <span style={{ fontSize: "14px", color: "#5a4a3c" }}>Вся переписка идёт через платформу</span>
      </div>
      <ChatsView threads={threads} initial={sp.t && threads.some((x) => x.id === sp.t) ? sp.t : null} base="/owner/chats" />
    </>
  );
}
