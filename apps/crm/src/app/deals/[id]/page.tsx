import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { currentUser } from "@/server/auth";
import { syncAutomation } from "@/server/automation";
import { can, staffNames, visibleDeal } from "@/server/crm";
import { ErrorNote, Shell, rub, when } from "@/components/Shell";
import { closeDealAction, moveDealAction, noteAction } from "../../actions";
import { openTasksFor } from "@/server/tasks";
import { TaskForm, TaskList } from "@/components/Tasks";

export const dynamic = "force-dynamic";
export const metadata = { title: "Сделка" };

const STATUS = { open: "В работе", won: "Выиграна", lost: "Проиграна" } as const;

export default async function Deal({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ e?: string }> }) {
  const u = await currentUser();
  if (!u) redirect("/login");
  if (!u.perms.has("crm.view")) redirect("/");
  await syncAutomation();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const deal = await visibleDeal(u, id);
  if (!deal) notFound();
  const { e } = await searchParams;
  const [names, tasks] = await Promise.all([staffNames(), openTasksFor(u, { dealId: deal.id })]);
  const edit = can(u, "crm.edit") && deal.status === "open";
  return (
    <Shell user={u}>
      <p className="muted">
        <Link href={`/deals?p=${deal.pipeline.key}`}>← {deal.pipeline.name}</Link>
      </p>
      <h1 data-testid="deal-title">{deal.title}</h1>
      <ErrorNote code={e} />
      <dl className="facts" data-testid="deal-facts">
        <dt>Статус</dt>
        <dd data-testid="deal-status">{STATUS[deal.status]}{deal.lostReason ? `: ${deal.lostReason}` : ""}</dd>
        <dt>Этап</dt>
        <dd data-testid="deal-stage">{deal.stage.name}</dd>
        <dt>Контакт</dt>
        <dd>
          <Link href={`/contacts/${deal.contact.id}`}>{deal.contact.name}</Link>
          {deal.contact.company ? ` · ${deal.contact.company}` : ""}
        </dd>
        <dt>Сумма</dt>
        <dd>{rub(deal.amountKopecks)}</dd>
        <dt>Ответственный</dt>
        <dd>{names.get(deal.ownerId) ?? "—"}</dd>
        <dt>Источник</dt>
        <dd>{deal.source ?? "—"}</dd>
      </dl>
      {deal.stage.exitCriteria && <p className="muted">Чтобы перейти дальше: {deal.stage.exitCriteria}</p>}

      {edit && (
        <div className="actions">
          <form action={moveDealAction} className="inline">
            <input type="hidden" name="dealId" value={deal.id} />
            <label>
              Этап
              <select name="stageId" defaultValue={deal.stageId}>
                {deal.pipeline.stages.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.sort}. {s.name}
                  </option>
                ))}
              </select>
            </label>
            <button type="submit" className="btn" data-testid="deal-move">
              Перевести
            </button>
          </form>
          <form action={closeDealAction} className="inline">
            <input type="hidden" name="dealId" value={deal.id} />
            <input type="hidden" name="result" value="won" />
            <button type="submit" className="btn ok" data-testid="deal-won">
              Выиграна
            </button>
          </form>
          <form action={closeDealAction} className="inline">
            <input type="hidden" name="dealId" value={deal.id} />
            <input type="hidden" name="result" value="lost" />
            <label>
              Причина проигрыша
              <select name="reason" defaultValue="">
                <option value="">—</option>
                {deal.pipeline.lostReasons.map((r) => (
                  <option key={r}>{r}</option>
                ))}
              </select>
            </label>
            <button type="submit" className="btn danger" data-testid="deal-lost">
              Проиграна
            </button>
          </form>
        </div>
      )}

      <h2>Задачи</h2>
      {edit && <TaskForm dealId={deal.id} />}
      <TaskList tasks={tasks} back={`/deals/${deal.id}`} overdueMark testId="deal-tasks" />

      <h2>История</h2>
      {can(u, "crm.edit") && (
        <form action={noteAction} className="inline">
          <input type="hidden" name="dealId" value={deal.id} />
          <label className="grow">
            Заметка
            <input name="text" required maxLength={4000} placeholder="Что обсудили, следующий шаг" />
          </label>
          <button type="submit" className="btn" data-testid="note-add">
            Добавить
          </button>
        </form>
      )}
      <ul className="feed" data-testid="deal-history">
        {deal.activities.map((a) => (
          <li key={a.id}>
            <span className="meta">
              {when(a.createdAt)} · {names.get(a.authorId) ?? "—"}
            </span>
            <span>{a.text}</span>
          </li>
        ))}
      </ul>
    </Shell>
  );
}
