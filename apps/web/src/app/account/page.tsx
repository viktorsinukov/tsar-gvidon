import type { Metadata } from "next";
import Link from "next/link";
import { DeleteAccount } from "@/components/account/DeleteAccount";
import { PushToggle } from "@/components/account/PushToggle";
import { pushPublicKey } from "@/server/push";
import { redirect } from "next/navigation";
import { maskPhone } from "@gvidon/shared";
import { currentSession } from "@/server/session";
import { bonusBalance } from "@/server/referral";
import { rub } from "@/lib/format";
import { RolePanel } from "./RolePanel";

export const metadata: Metadata = { title: "Кабинет" };
export const dynamic = "force-dynamic";

export default async function AccountPage() {
  const s = await currentSession();
  if (!s) redirect("/login");
  const bonus = await bonusBalance(s.userId);
  return (
    <main className="mx-auto max-w-2xl px-6 py-12">
      <h1 className="font-display mb-1 text-3xl text-navy">Кабинет</h1>
      <p className="mb-8 text-ink/70" data-testid="masked-phone">
        {maskPhone(s.phone)}
      </p>
      <p className="mb-4 rounded-xl bg-paper px-4 py-3" data-testid="bonus-balance">
        Бонусы: <b>{rub(bonus)}</b> <span className="text-sm text-ink/60">— спишутся при оплате заказа</span>
      </p>
      <div className="mb-8 flex flex-wrap gap-3">
        <Link href="/account/orders" className="btn inline-flex items-center rounded-full border border-navy/30 px-5 text-navy">
          Мои заказы
        </Link>
        <Link href="/" className="btn inline-flex items-center rounded-full border border-navy/30 px-5 text-navy">
          Найти баню
        </Link>
        <Link href="/account/referral" className="btn inline-flex items-center rounded-full border border-navy/30 px-5 text-navy">
          Пригласи друга
        </Link>
      </div>
      <RolePanel roles={s.roles} activeRole={s.activeRole} />
      <section className="mt-10 rounded-2xl bg-paper p-5">
        {s.roles.includes("owner") ? (
          <Link href="/owner" className="btn inline-flex items-center rounded-full bg-navy px-5 font-medium text-paper">
            Кабинет владельца
          </Link>
        ) : (
          <>
            <h2 className="mb-2 text-lg font-semibold text-navy">У вас есть баня?</h2>
            <p className="mb-4 text-sm text-ink/70">Сдавайте её через «Царь Гвидон» — заказы, доставка и выплаты в одном кабинете.</p>
            <Link href="/become-owner" className="btn inline-flex items-center rounded-full bg-navy px-5 font-medium text-paper">
              Стать владельцем
            </Link>
          </>
        )}
      </section>
      <section className="mt-4 rounded-2xl bg-paper p-5">
        {s.roles.includes("driver") ? (
          <Link href="/driver" className="btn inline-flex items-center rounded-full bg-navy px-5 font-medium text-paper">
            Кабинет водителя
          </Link>
        ) : (
          <>
            <h2 className="mb-2 text-lg font-semibold text-navy">Есть машина с фаркопом?</h2>
            <p className="mb-4 text-sm text-ink/70">Возите бани рядом с домом: доставки и заборы в вашем радиусе, выплаты раз в 14 дней.</p>
            <Link href="/become-driver" className="btn inline-flex items-center rounded-full border border-navy/30 px-5 text-navy">
              Стать водителем
            </Link>
          </>
        )}
      </section>
      <PushToggle publicKey={pushPublicKey()} />
      <Link href="/account/notifications" className="btn mt-4 inline-flex items-center rounded-full border border-navy/30 px-5 text-navy" data-testid="notify-settings-link">
        Настройки уведомлений
      </Link>
      <DeleteAccount />
    </main>
  );
}
