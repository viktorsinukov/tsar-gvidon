import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ReferralScreen } from "@/components/referral/ReferralScreen";
import { currentSession } from "@/server/session";

export const metadata: Metadata = { title: "Пригласи друга" };
export const dynamic = "force-dynamic";

export default async function AccountReferral() {
  const s = await currentSession();
  if (!s) redirect("/login?next=/account/referral");
  return (
    <main className="mx-auto max-w-4xl px-6 py-10">
      <Link href="/account" className="text-sm text-navy underline">
        ← Профиль
      </Link>
      <h1 className="font-display mb-6 mt-2 text-3xl text-navy">Пригласи друга</h1>
      <ReferralScreen userId={s.userId} partner={s.roles.some((r) => r !== "client")} />
    </main>
  );
}
