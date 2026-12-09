import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@gvidon/db";
import { currentUser } from "@/server/auth";
import { can, ownScope, staffNames } from "@/server/crm";
import { recentCalls, telephonyEnabled } from "@/server/telephony";
import { ErrorNote, Shell, when } from "@/components/Shell";
import { extensionAction } from "../actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Звонки" };

const STATUS = { ringing: "звонит", answered: "на линии", completed: "состоялся", missed: "пропущен", failed: "без ответа" } as const;

export default async function Calls({ searchParams }: { searchParams: Promise<{ e?: string; ok?: string }> }) {
  const u = await currentUser();
  if (!u) redirect("/login");
  if (!u.perms.has("crm.view")) redirect("/");
  const sp = await searchParams;
  const [calls, names, ext] = await Promise.all([recentCalls(u), staffNames(), prisma.crmStaffPhone.findUnique({ where: { userId: u.userId } })]);
  const contacts = await prisma.crmContact.findMany({ where: { id: { in: calls.map((c) => c.contactId).filter((x): x is string => !!x) }, ...ownScope(u) }, select: { id: true, name: true } });
  return (
    <Shell user={u}>
      <h1>Звонки</h1>
      {!telephonyEnabled() && <p className="muted">Телефония ещё не подключена: выберите оператора, и звонки появятся здесь.</p>}
      <ErrorNote code={sp.e} />
      {can(u, "crm.edit") && (
        <form action={extensionAction} className="inline" data-testid="extension-form">
          <label>
            Мой внутренний номер у оператора
            <input name="extension" defaultValue={ext?.extension ?? ""} inputMode="numeric" pattern="\d{2,6}" placeholder="101" />
          </label>
          <button type="submit" className="btn small">
            Сохранить
          </button>
          {sp.ok && <span className="muted">Сохранено</span>}
        </form>
      )}
      <table data-testid="calls-table">
        <thead>
          <tr>
            <th>Когда</th>
            <th>Кто</th>
            <th>Тип</th>
            <th>Итог</th>
            <th>Сотрудник</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {calls.map((c) => {
            const contact = contacts.find((x) => x.id === c.contactId);
            return (
              <tr key={c.id} className={c.status === "missed" ? "late" : ""}>
                <td>{when(c.startedAt)}</td>
                <td>{contact ? <Link href={`/contacts/${contact.id}`}>{contact.name}</Link> : <span className="mono">{c.phoneLast4 ? `+7 *** ***-${c.phoneLast4.slice(0, 2)}-${c.phoneLast4.slice(2)}` : "скрыт"}</span>}</td>
                <td>{c.direction === "inbound" ? "входящий" : "исходящий"}</td>
                <td>
                  {STATUS[c.status]}
                  {c.durationSec ? `, ${Math.max(1, Math.round(c.durationSec / 60))} мин` : ""}
                </td>
                <td>{c.staffId ? (names.get(c.staffId) ?? "—") : "—"}</td>
                <td>{!c.contactId && can(u, "crm.edit") && <Link href={`/deals/new?fromCall=${c.id}`}>Создать контакт и сделку</Link>}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Shell>
  );
}
