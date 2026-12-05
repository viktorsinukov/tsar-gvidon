import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { maskPhone } from "@gvidon/shared";
import { currentSession } from "@/server/session";
import { RolePanel } from "./RolePanel";

export const metadata: Metadata = { title: "Кабинет" };
export const dynamic = "force-dynamic";

export default async function AccountPage() {
  const s = await currentSession();
  if (!s) redirect("/login");
  return (
    <main className="mx-auto max-w-2xl px-6 py-12">
      <h1 className="font-display mb-1 text-3xl text-navy">Кабинет</h1>
      <p className="mb-8 text-ink/70" data-testid="masked-phone">
        {maskPhone(s.phone)}
      </p>
      <RolePanel roles={s.roles} activeRole={s.activeRole} />
    </main>
  );
}
