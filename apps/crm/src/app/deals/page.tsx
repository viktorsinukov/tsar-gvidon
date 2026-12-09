import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/server/auth";
import { syncAutomation } from "@/server/automation";
import { board, can, staffNames } from "@/server/crm";
import { Shell, rub } from "@/components/Shell";

export const dynamic = "force-dynamic";
export const metadata = { title: "Сделки" };

/** Доска воронки: колонки — этапы, карточки — открытые сделки (свои, или все с правом «все записи»). */
export default async function Deals({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const u = await currentUser();
  if (!u) redirect("/login");
  if (!u.perms.has("crm.view")) redirect("/");
  await syncAutomation();
  const { p } = await searchParams;
  const b = await board(u, p ?? "owners");
  const names = await staffNames();
  if (!b) return <Shell user={u}>Воронки ещё не настроены.</Shell>;
  return (
    <Shell user={u}>
      <div className="bar">
        <h1>Сделки</h1>
        {can(u, "crm.edit") && (
          <Link className="btn" href={`/deals/new?pipeline=${b.pipeline.id}`} data-testid="deal-new">
            + Новая сделка
          </Link>
        )}
      </div>
      <nav className="tabs" aria-label="Воронки">
        {b.all.map((x) => (
          <Link key={x.id} href={`/deals?p=${x.key}`} aria-current={x.id === b.pipeline.id ? "page" : undefined}>
            {x.name}
          </Link>
        ))}
      </nav>
      <p className="muted">{can(u, "crm.all") ? "Все сделки воронки." : "Ваши сделки (вы — ответственный)."} Красная метка — сделка дольше обычного срока на этапе.</p>
      <div className="board" data-testid="deal-board">
        {b.columns.map((c) => (
          <section key={c.stage.id} className="col" aria-label={c.stage.name}>
            <h2 title={c.stage.exitCriteria ?? ""}>
              {c.stage.name} <span className="count">{c.deals.length}</span>
            </h2>
            {c.deals.map((d) => (
              <Link key={d.id} href={`/deals/${d.id}`} className={`deal${d.overdue ? " overdue" : ""}`} data-testid="deal-card">
                <strong>{d.title}</strong>
                <span>{d.contact.company ?? d.contact.name}</span>
                <span className="meta">
                  {rub(d.amountKopecks)} · {names.get(d.ownerId) ?? "—"}
                  {d.overdue && <span className="late"> · просрочено</span>}
                </span>
              </Link>
            ))}
          </section>
        ))}
      </div>
    </Shell>
  );
}
