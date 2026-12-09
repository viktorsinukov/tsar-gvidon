import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/server/auth";
import { can, contacts, staffNames } from "@/server/crm";
import { Shell } from "@/components/Shell";

export const dynamic = "force-dynamic";
export const metadata = { title: "Контакты" };

export default async function Contacts({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const u = await currentUser();
  if (!u) redirect("/login");
  if (!u.perms.has("crm.view")) redirect("/");
  const { q = "" } = await searchParams;
  const [list, names] = await Promise.all([contacts(u, q), staffNames()]);
  return (
    <Shell user={u}>
      <h1>Контакты</h1>
      <form className="inline" action="/contacts">
        <label className="grow">
          Поиск
          <input name="q" defaultValue={q} placeholder="Имя, компания или 4 последние цифры телефона" />
        </label>
        <button type="submit" className="btn">
          Найти
        </button>
      </form>
      <p className="muted">{can(u, "crm.all") ? "Все контакты." : "Ваши контакты."} Телефоны показаны маской; полный номер — в карточке, если есть право.</p>
      <table data-testid="contacts-table">
        <thead>
          <tr>
            <th>Контакт</th>
            <th>Телефон</th>
            <th>Город</th>
            <th>Сделок</th>
            <th>Ответственный</th>
            <th>Основание</th>
          </tr>
        </thead>
        <tbody>
          {list.map((c) => (
            <tr key={c.id}>
              <td>
                <Link href={`/contacts/${c.id}`}>{c.name}</Link>
                {c.company ? ` · ${c.company}` : ""}
              </td>
              <td className="mono">{c.phoneLast4 ? `+7 *** ***-${c.phoneLast4.slice(0, 2)}-${c.phoneLast4.slice(2)}` : "—"}</td>
              <td>{c.city ?? "—"}</td>
              <td>{c._count.deals}</td>
              <td>{names.get(c.ownerId) ?? "—"}</td>
              <td>{c.consentPdAt ? "согласие" : "деловой контакт"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Shell>
  );
}
