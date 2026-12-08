import { redirect } from "next/navigation";
import { CabinetShell } from "@/components/cabinet/CabinetShell";
import { requireOwner } from "@/server/owner";
import { ownerNav } from "@/server/ownerNav";
import { currentSession } from "@/server/session";

export const dynamic = "force-dynamic";

/** Кабинет владельца: каркас по прототипам 5.x (колонка разделов слева, «+ Добавить баню» внизу). */
export default async function OwnerLayout({ children }: { children: React.ReactNode }) {
  const session = await currentSession();
  if (!session) redirect("/login");
  const owner = await requireOwner();
  if (!owner) redirect("/become-owner");
  const { who, nav } = await ownerNav(session.userId);
  return (
    <CabinetShell
      who={who}
      nav={nav}
      bottom={[{ href: "/owner/baths?new=1", label: "+ Добавить баню", accent: true }]}
      label="Кабинет владельца"
      banner={
        owner.partnerStatus === "pending" ? (
          <p style={{ margin: 0, padding: "10px 14px", borderRadius: "12px", background: "#f9eeda", color: "#7b5a12", fontSize: "14px", fontWeight: 600 }}>Профиль на проверке: модератор проверит данные вместе с первой баней.</p>
        ) : null
      }
    >
      {children}
    </CabinetShell>
  );
}
