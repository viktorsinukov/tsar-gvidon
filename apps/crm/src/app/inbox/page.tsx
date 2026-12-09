import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/server/auth";
import { staffNames } from "@/server/crm";
import { threads, type InboxFilter } from "@/server/inbox";
import { Shell, when } from "@/components/Shell";

export const dynamic = "force-dynamic";
export const metadata = { title: "Входящие" };

const FILTERS: { key: InboxFilter; label: string }[] = [
  { key: "waiting", label: "Ждут ответа" },
  { key: "mine", label: "Мои" },
  { key: "all", label: "Все открытые" },
  { key: "closed", label: "Закрытые" },
];
const SOURCE: Record<string, string> = { site: "сайт", telegram: "Telegram", crm: "CRM" };

/** Единый ящик: обращения в поддержку с сайта и из Telegram в одной ленте. */
export default async function Inbox({ searchParams }: { searchParams: Promise<{ f?: string }> }) {
  const u = await currentUser();
  if (!u) redirect("/login");
  if (!u.perms.has("inbox.view")) redirect("/");
  const { f } = await searchParams;
  const filter = (FILTERS.find((x) => x.key === f)?.key ?? "waiting") as InboxFilter;
  const [list, names] = await Promise.all([threads(u, filter), staffNames()]);
  return (
    <Shell user={u}>
      <h1>Входящие</h1>
      <p className="muted">Чат поддержки на сайте и сообщения боту в Telegram. Почта подключится позже.</p>
      <nav className="tabs" aria-label="Фильтр">
        {FILTERS.map((x) => (
          <Link key={x.key} href={`/inbox?f=${x.key}`} aria-current={x.key === filter ? "page" : undefined}>
            {x.label}
          </Link>
        ))}
      </nav>
      {list.length === 0 ? (
        <p className="muted" data-testid="inbox-empty">
          Пусто
        </p>
      ) : (
        <ul className="feed" data-testid="inbox-list">
          {list.map((t) => (
            <li key={t.thread_id}>
              <Link href={`/inbox/${t.thread_id}`} className="thread">
                <strong>{t.user_name ?? "Пользователь"}</strong>
                {t.last_author === "user" && !t.closed_at && <span className="badge">ждёт</span>}
              </Link>
              <span>{t.last_text.slice(0, 160)}</span>
              <span className="meta">
                {when(t.last_at)} · {SOURCE[t.last_source] ?? t.last_source}
                {t.assignee_id ? ` · ведёт ${names.get(t.assignee_id) ?? "—"}` : " · не закреплено"}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Shell>
  );
}
