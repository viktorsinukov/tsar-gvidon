import Link from "next/link";
import type { CrmTaskKind } from "@gvidon/db";
import { completeTaskAction, createTaskAction } from "@/app/actions";
import { TASK_KINDS } from "@/server/tasks";
import { when } from "./Shell";

type Task = { id: string; title: string; kind: CrmTaskKind; dueAt: Date; doneAt: Date | null; deal: { id: string; title: string } | null; contact: { id: string; name: string } | null };

/** Список задач с кнопкой «Выполнено». back — куда вернуться после отметки. */
export function TaskList({ tasks, back, overdueMark = false, testId }: { tasks: Task[]; back: string; overdueMark?: boolean; testId?: string }) {
  if (tasks.length === 0) return <p className="muted">Нет задач</p>;
  // eslint-disable-next-line react-hooks/purity -- серверный компонент: отрисовывается один раз на запрос, «сейчас» — время запроса
  const now = Date.now();
  return (
    <ul className="feed" data-testid={testId}>
      {tasks.map((t) => (
        <li key={t.id} className={`task${overdueMark && !t.doneAt && t.dueAt.getTime() < now ? " late" : ""}`}>
          <span>
            <strong>{TASK_KINDS[t.kind]}</strong> — {t.title}
          </span>
          <span className="meta">
            {when(t.dueAt)}
            {t.deal && (
              <>
                {" · "}
                <Link href={`/deals/${t.deal.id}`}>{t.deal.title}</Link>
              </>
            )}
            {!t.deal && t.contact && (
              <>
                {" · "}
                <Link href={`/contacts/${t.contact.id}`}>{t.contact.name}</Link>
              </>
            )}
            {t.doneAt && ` · выполнено ${when(t.doneAt)}`}
          </span>
          {!t.doneAt && (
            <form action={completeTaskAction}>
              <input type="hidden" name="taskId" value={t.id} />
              <input type="hidden" name="back" value={back} />
              <button type="submit" className="btn small" data-testid="task-done">
                Выполнено
              </button>
            </form>
          )}
        </li>
      ))}
    </ul>
  );
}

/** Форма новой задачи; по умолчанию — звонок завтра в 10:00 по Москве. */
export function TaskForm({ dealId, contactId }: { dealId?: string; contactId?: string }) {
  // eslint-disable-next-line react-hooks/purity -- серверный компонент: отрисовывается один раз на запрос, «сейчас» — время запроса
  const tomorrow = new Date(Date.now() + 3 * 3_600_000 + 86_400_000).toISOString().slice(0, 10);
  return (
    <form action={createTaskAction} className="inline" data-testid="task-form">
      {dealId && <input type="hidden" name="dealId" value={dealId} />}
      {contactId && <input type="hidden" name="contactId" value={contactId} />}
      <label>
        Что сделать
        <select name="kind" defaultValue="call">
          {(Object.keys(TASK_KINDS) as CrmTaskKind[]).map((k) => (
            <option key={k} value={k}>
              {TASK_KINDS[k]}
            </option>
          ))}
        </select>
      </label>
      <label className="grow">
        Задача
        <input name="title" required minLength={2} maxLength={300} placeholder="Например, перезвонить и обсудить залог" />
      </label>
      <label>
        Дата
        <input name="date" type="date" required defaultValue={tomorrow} />
      </label>
      <label>
        Время
        <input name="time" type="time" defaultValue="10:00" />
      </label>
      <button type="submit" className="btn" data-testid="task-add">
        Поставить задачу
      </button>
    </form>
  );
}
