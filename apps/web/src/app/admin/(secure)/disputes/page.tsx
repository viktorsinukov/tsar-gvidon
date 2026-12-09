import type { Metadata } from "next";
import { prisma } from "@gvidon/db";
import { dt } from "@/lib/format";
import { guardPage } from "@/server/staff";

export const metadata: Metadata = { title: "Споры" };

const STAGE: Record<string, string> = { handover: "Выдача", return: "Сдача клиентом", pickup: "Забор" };

/**
 * Споры по актам забора: все акты заказа и фото рядом (ТЗ 11).
 * Решение по залогу (удержание или возврат) подключится вместе с оплатой (этап 5).
 */
export default async function Disputes() {
  await guardPage("disputes.view");
  const disputed = await prisma.act.findMany({ where: { status: "disputed" }, orderBy: { createdAt: "asc" }, take: 50, select: { orderId: true } });
  const orders = await prisma.order.findMany({
    where: { id: { in: disputed.map((d) => d.orderId) } },
    select: {
      id: true,
      number: true,
      bath: { select: { title: true } },
      acts: { orderBy: { createdAt: "asc" }, include: { media: { where: { status: "ready" }, select: { id: true } } } },
    },
  });
  return (
    <>
      <h1 className="font-display mb-6 text-3xl text-navy">Споры по актам</h1>
      {orders.length === 0 ? (
        <p className="text-ink/70">Открытых споров нет.</p>
      ) : (
        <ul className="flex flex-col gap-6" data-testid="disputes">
          {orders.map((o) => (
            <li key={o.id} className="rounded-2xl border border-navy/10 p-4">
              <h2 className="mb-3 font-semibold text-navy">
                Заказ №{o.number} · {o.bath.title}
              </h2>
              <div className="grid gap-4 md:grid-cols-3">
                {o.acts.map((a) => (
                  <div key={a.id} className={`rounded-xl p-3 text-sm ${a.status === "disputed" ? "bg-red-50" : "bg-paper"}`}>
                    <p className="font-medium">
                      {STAGE[a.stage]} · {a.status === "disputed" ? "оспорен" : a.status === "signed" ? "подписан" : "черновик"} · {dt(a.createdAt)}
                    </p>
                    <div className="my-2 flex flex-wrap gap-2">
                      {a.media.map((m) => (
                        // eslint-disable-next-line @next/next/no-img-element -- фото актов, выдача с проверкой прав
                        <img key={m.id} src={`/api/media/${m.id}`} alt="Фото акта" className="h-20 w-28 rounded object-cover" />
                      ))}
                    </div>
                    {a.decision && <p>Решение владельца: {a.decision}</p>}
                    {a.notes && <p className="whitespace-pre-line">{a.notes}</p>}
                  </div>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
