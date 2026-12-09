import { redirect } from "next/navigation";
import { currentUser } from "@/server/auth";
import { can } from "@/server/crm";
import { myTasks } from "@/server/tasks";
import { ErrorNote, Shell } from "@/components/Shell";
import { TaskForm, TaskList } from "@/components/Tasks";

export const dynamic = "force-dynamic";
export const metadata = { title: "Задачи" };

/** Мои дела: просроченные сверху и красным, дальше сегодня, завтра, позже. */
export default async function Tasks({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  const u = await currentUser();
  if (!u) redirect("/login");
  if (!u.perms.has("crm.view")) redirect("/");
  const { e } = await searchParams;
  const t = await myTasks(u);
  return (
    <Shell user={u}>
      <h1>Задачи</h1>
      <ErrorNote code={e} />
      {can(u, "crm.edit") && <TaskForm />}
      <h2 className={t.overdue.length ? "late" : ""}>Просрочено · {t.overdue.length}</h2>
      <TaskList tasks={t.overdue} back="/tasks" overdueMark testId="tasks-overdue" />
      <h2>Сегодня · {t.today.length}</h2>
      <TaskList tasks={t.today} back="/tasks" testId="tasks-today" />
      <h2>Завтра · {t.tomorrow.length}</h2>
      <TaskList tasks={t.tomorrow} back="/tasks" testId="tasks-tomorrow" />
      <h2>Позже · {t.later.length}</h2>
      <TaskList tasks={t.later} back="/tasks" testId="tasks-later" />
      <h2>Недавно выполнено</h2>
      <TaskList tasks={t.done} back="/tasks" testId="tasks-done" />
    </Shell>
  );
}
