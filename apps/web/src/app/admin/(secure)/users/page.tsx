import type { Metadata } from "next";
import { headers } from "next/headers";
import { prisma } from "@gvidon/db";
import { maskPhone } from "@gvidon/shared";
import { clientIp, hashIp } from "@/server/crypto";
import { audit, staffState, guardPage } from "@/server/staff";

export const metadata: Metadata = { title: "Пользователи" };

const ROLE: Record<string, string> = { client: "клиент", owner: "владелец", driver: "водитель", bather: "банщик" };

export default async function UsersPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  await guardPage("users.view");
  const st = await staffState();
  const page = Math.max(1, Math.min(10_000, Number((await searchParams).page) || 1));
  const take = 50;
  const users = await prisma.user.findMany({
    orderBy: { createdAt: "desc" },
    skip: (page - 1) * take,
    take,
    select: { id: true, phone: true, status: true, createdAt: true, roles: { select: { role: true } } },
  });
  // Просмотр списка с персональными данными фиксируется в журнале.
  if (st.kind === "ok") {
    await audit(st.session.userId, "admin.users.view", hashIp(clientIp(await headers())), { page }, { type: "users" });
  }
  return (
    <>
      <h1 className="font-display mb-6 text-3xl text-navy">Пользователи</h1>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm" data-testid="users-table">
          <thead className="text-ink/70">
            <tr>
              <th className="py-2 pr-4 font-medium">Телефон</th>
              <th className="py-2 pr-4 font-medium">Роли</th>
              <th className="py-2 pr-4 font-medium">Статус</th>
              <th className="py-2 font-medium">Регистрация</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} className="border-t border-navy/10">
                <td className="py-2 pr-4 font-mono">{maskPhone(u.phone)}</td>
                <td className="py-2 pr-4">{u.roles.map((r) => ROLE[r.role] ?? r.role).join(", ")}</td>
                <td className="py-2 pr-4">{u.status}</td>
                <td className="py-2">{u.createdAt.toLocaleString("ru-RU", { timeZone: "Europe/Moscow" })}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
