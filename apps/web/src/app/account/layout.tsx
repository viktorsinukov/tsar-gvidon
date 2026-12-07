import { redirect } from "next/navigation";
import { CabinetShell } from "@/components/cabinet/CabinetShell";
import { CLIENT_BOTTOM, clientNav } from "@/server/clientNav";
import { currentSession } from "@/server/session";

export const dynamic = "force-dynamic";

/** Кабинет клиента: каркас по прототипам 7.x. */
export default async function AccountLayout({ children }: { children: React.ReactNode }) {
  const s = await currentSession();
  if (!s) redirect("/login");
  const { who, nav } = await clientNav(s.userId);
  return (
    <CabinetShell who={who} nav={nav} bottom={CLIENT_BOTTOM} label="Кабинет клиента">
      {children}
    </CabinetShell>
  );
}
