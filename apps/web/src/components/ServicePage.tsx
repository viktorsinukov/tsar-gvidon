import Link from "next/link";
import { PublicHeader } from "./PublicHeader";
import { RequestForm } from "./RequestForm";

/** Общий макет страниц «Сертификаты» и «Корпоративы»: заголовок, преимущества, форма заявки. */
export function ServicePage({ kind, kicker, title, lead, points }: { kind: "certificate" | "corporate"; kicker: string; title: string; lead: string; points: { t: string; d: string }[] }) {
  return (
    <>
      <PublicHeader />
      <main>
        <section className="bg-navy text-paper">
          <div className="mx-auto max-w-[1240px] px-6 py-14">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-gold-soft">{kicker}</p>
            <h1 className="font-display mt-3 text-4xl leading-tight sm:text-5xl">{title}</h1>
            <p className="mt-4 max-w-2xl text-lg text-paper/80">{lead}</p>
          </div>
        </section>
        <section className="mx-auto grid max-w-[1240px] gap-10 px-6 py-12 lg:grid-cols-[1fr_minmax(0,420px)]">
          <div>
            <ul className="grid gap-4 sm:grid-cols-2">
              {points.map((p) => (
                <li key={p.t} className="rounded-2xl bg-white p-5">
                  <h2 className="font-semibold text-navy">{p.t}</h2>
                  <p className="mt-1 text-sm text-ink/70">{p.d}</p>
                </li>
              ))}
            </ul>
            <p className="mt-6 text-sm text-ink/70">
              Хотите выбрать баню сами?{" "}
              <Link href="/#poisk" className="text-navy underline">
                Найдите свободную баню
              </Link>{" "}
              с итоговой ценой и доставкой.
            </p>
          </div>
          <div>
            <h2 className="font-display mb-3 text-2xl text-navy">Оставить заявку</h2>
            <RequestForm kind={kind} />
          </div>
        </section>
      </main>
    </>
  );
}
