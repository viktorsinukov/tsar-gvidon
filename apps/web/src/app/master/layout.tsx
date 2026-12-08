import { redirect } from "next/navigation";
import { prisma } from "@gvidon/db";
import { CabinetShell } from "@/components/cabinet/CabinetShell";
import { OnlineToggle } from "@/components/bather/OnlineToggle";
import { requireBather, requestsForBather } from "@/server/bathers";
import { currentSession } from "@/server/session";

export const dynamic = "force-dynamic";

/** Кабинет банщика по прототипам 10.x. */
export default async function MasterLayout({ children }: { children: React.ReactNode }) {
  const s = await currentSession();
  if (!s) redirect("/login?next=/master");
  const b = await requireBather();
  if (!b) redirect("/become-bather");
  const [user, reqs, chats] = await Promise.all([
    prisma.user.findUnique({ where: { id: s.userId }, select: { name: true } }),
    requestsForBather(s.userId, b.profile),
    prisma.chatThread.count({ where: { members: { some: { userId: s.userId, role: "bather" } } } }),
  ]);
  const fresh = reqs.filter((x) => !x.mine && x.r.status === "open").length;
  return (
    <CabinetShell
      who={`Кабинет банщика · ${user?.name ?? ""}`}
      label="Кабинет банщика"
      nav={[
        { href: "/master", label: "Анкета и профиль" },
        { href: "/master/requests", label: fresh ? `Заявки · ${fresh} ${fresh === 1 ? "новая" : "новые"}` : "Заявки", testId: "nav-requests" },
        { href: "/master/jobs", label: "Выезды, выплаты, отзывы" },
        { href: "/master/chats", label: "Чаты", count: chats },
        { href: "/master/referral", label: "🎁 Рефералы" },
      ]}
      footer={<OnlineToggle onLine={b.profile.onLine} area={`${b.profile.cityName} и ${b.profile.radiusKm} км вокруг`} />}
      bottom={[{ href: "/master/chats?support=1", label: "Поддержка 24/7" }]}
    >
      {children}
    </CabinetShell>
  );
}
