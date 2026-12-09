import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@gvidon/db";
import { currentUser } from "@/server/auth";
import { can, staffNames, visibleContact } from "@/server/crm";
import { ErrorNote, Shell, rub, when } from "@/components/Shell";
import { callAction, noteAction } from "../../actions";
import { telephonyEnabled } from "@/server/telephony";
import { RevealPhone } from "./RevealPhone";
import { openTasksFor } from "@/server/tasks";
import { TaskForm, TaskList } from "@/components/Tasks";

export const dynamic = "force-dynamic";
export const metadata = { title: "Контакт" };

export default async function Contact({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ e?: string; called?: string }> }) {
  const u = await currentUser();
  if (!u) redirect("/login");
  if (!u.perms.has("crm.view")) redirect("/");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const c = await visibleContact(u, id);
  if (!c) notFound();
  const { e, called } = await searchParams;
  const [deals, activities, names, tasks] = await Promise.all([
    prisma.crmDeal.findMany({ where: { contactId: c.id }, orderBy: { createdAt: "desc" }, select: { id: true, title: true, status: true, amountKopecks: true, stage: { select: { name: true } }, pipeline: { select: { name: true } } } }),
    prisma.crmActivity.findMany({ where: { contactId: c.id }, orderBy: { createdAt: "desc" }, take: 100 }),
    staffNames(),
    openTasksFor(u, { contactId: c.id }),
  ]);
  return (
    <Shell user={u}>
      <p className="muted">
        <Link href="/contacts">← Контакты</Link>
      </p>
      <h1 data-testid="contact-name">{c.name}</h1>
      <ErrorNote code={e} />
      {called && (
        <p className="muted" role="status" data-testid="call-started">
          Звонок запущен: возьмите трубку на своём телефоне — оператор соединит с клиентом.
        </p>
      )}
      <dl className="facts">
        <dt>Тип</dt>
        <dd>{c.kind === "company" ? "Компания" : "Человек"}</dd>
        <dt>Компания, должность</dt>
        <dd>{[c.company, c.position].filter(Boolean).join(", ") || "—"}</dd>
        <dt>Телефон</dt>
        <dd>
          {c.phoneLast4 ? (
            <>
              <span className="mono">+7 *** ***-{c.phoneLast4.slice(0, 2)}-{c.phoneLast4.slice(2)}</span> {can(u, "crm.pii") && <RevealPhone contactId={c.id} />}
              {telephonyEnabled() && can(u, "crm.edit") && (
                <form action={callAction} className="inline">
                  <input type="hidden" name="contactId" value={c.id} />
                  <button type="submit" className="btn small" data-testid="call-contact">
                    Позвонить
                  </button>
                </form>
              )}
            </>
          ) : (
            "—"
          )}
        </dd>
        <dt>Город</dt>
        <dd>{c.city ?? "—"}</dd>
        <dt>Источник</dt>
        <dd>{c.source ?? "—"}</dd>
        <dt>Основание обработки</dt>
        <dd data-testid="contact-consent">
          {c.consentPdAt ? `согласие от ${when(c.consentPdAt)}` : `деловой контакт: ${c.consentNote ?? "—"}`}
          {c.consentAdsAt ? " · согласие на рекламу" : " · без согласия на рекламу"}
        </dd>
        <dt>Ответственный</dt>
        <dd>{names.get(c.ownerId) ?? "—"}</dd>
      </dl>
      <h2>Сделки</h2>
      <ul className="feed">
        {deals.map((d) => (
          <li key={d.id}>
            <Link href={`/deals/${d.id}`}>{d.title}</Link>
            <span className="meta">
              {d.pipeline.name} · {d.status === "open" ? d.stage.name : d.status === "won" ? "выиграна" : "проиграна"} · {rub(d.amountKopecks)}
            </span>
          </li>
        ))}
      </ul>
      <h2>Задачи</h2>
      {can(u, "crm.edit") && <TaskForm contactId={c.id} />}
      <TaskList tasks={tasks} back={`/contacts/${c.id}`} overdueMark testId="contact-tasks" />
      <h2>История</h2>
      {can(u, "crm.edit") && (
        <form action={noteAction} className="inline">
          <input type="hidden" name="contactId" value={c.id} />
          <label className="grow">
            Заметка
            <input name="text" required maxLength={4000} />
          </label>
          <button type="submit" className="btn">
            Добавить
          </button>
        </form>
      )}
      <ul className="feed" data-testid="contact-history">
        {activities.map((a) => (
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
