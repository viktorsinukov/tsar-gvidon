import Link from "next/link";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { currentUser } from "@/server/auth";
import { prisma } from "@gvidon/db";
import { ownScope, staffNames } from "@/server/crm";
import { thread } from "@/server/inbox";
import { ErrorNote, Shell, when } from "@/components/Shell";
import { inboxStateAction, replyAction } from "../../actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Обращение" };

const SOURCE: Record<string, string> = { site: "с сайта", telegram: "из Telegram", crm: "из CRM" };

export default async function InboxThread({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ e?: string }> }) {
  const u = await currentUser();
  if (!u) redirect("/login");
  if (!u.perms.has("inbox.view")) redirect("/");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const t = await thread(u, id, await headers());
  if (!t) notFound();
  const { e } = await searchParams;
  const names = await staffNames();
  // Карточка в CRM, если контакт с тем же телефоном есть у сотрудника (связь — по пользователю сайта)
  const contact = u.perms.has("crm.view") ? await prisma.crmContact.findFirst({ where: { siteUserId: t.user_id, ...ownScope(u) }, select: { id: true, name: true } }) : null;
  const edit = u.perms.has("inbox.edit");
  const closed = !!t.state?.closedAt;
  return (
    <Shell user={u}>
      <p className="muted">
        <Link href="/inbox">← Входящие</Link>
      </p>
      <h1 data-testid="thread-user">{t.user_name ?? "Пользователь"}</h1>
      <p className="muted">
        {closed ? "Обращение закрыто" : "Открыто"}
        {t.state?.assigneeId ? ` · ведёт ${names.get(t.state.assigneeId) ?? "—"}` : " · не закреплено"}
        {t.has_telegram ? " · Telegram подключён: ответ придёт и туда, если пользователь писал из бота" : ""}
      </p>
      {contact && (
        <p>
          Контакт в CRM: <Link href={`/contacts/${contact.id}`} data-testid="thread-contact">{contact.name}</Link>
        </p>
      )}
      <ErrorNote code={e} />
      <ul className="chat" data-testid="thread-messages">
        {t.messages.map((m) => (
          <li key={m.id} className={m.author_kind}>
            <span className="meta">
              {m.author_kind === "user" ? (t.user_name ?? "Пользователь") : m.author_kind === "staff" ? (names.get(m.author_id ?? "") ?? "Поддержка") : "Система"} · {when(m.created_at)} · {SOURCE[m.source] ?? m.source}
            </span>
            <span>{m.text}</span>
          </li>
        ))}
      </ul>
      {edit && (
        <>
          <form action={replyAction} className="inline">
            <input type="hidden" name="threadId" value={id} />
            <label className="grow">
              Ответ
              <input name="text" required maxLength={4000} placeholder="Ответ пользователю" />
            </label>
            <button type="submit" className="btn" data-testid="reply-send">
              Отправить
            </button>
          </form>
          <div className="actions">
            {t.state?.assigneeId !== u.userId && (
              <form action={inboxStateAction}>
                <input type="hidden" name="threadId" value={id} />
                <input type="hidden" name="action" value="take" />
                <button type="submit" className="btn small" data-testid="thread-take">
                  Взять себе
                </button>
              </form>
            )}
            <form action={inboxStateAction}>
              <input type="hidden" name="threadId" value={id} />
              <input type="hidden" name="action" value={closed ? "reopen" : "close"} />
              <button type="submit" className="btn small" data-testid="thread-close">
                {closed ? "Открыть снова" : "Закрыть обращение"}
              </button>
            </form>
          </div>
        </>
      )}
    </Shell>
  );
}
