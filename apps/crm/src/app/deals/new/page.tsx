import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/server/auth";
import { can, pipelines } from "@/server/crm";
import { ErrorNote, Shell } from "@/components/Shell";
import { createDealAction } from "../../actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Новая сделка" };

export default async function NewDeal({ searchParams }: { searchParams: Promise<{ pipeline?: string; e?: string; existing?: string; fromCall?: string }> }) {
  const u = await currentUser();
  if (!u) redirect("/login");
  if (!u.perms.has("crm.view")) redirect("/");
  if (!can(u, "crm.edit")) redirect("/deals");
  const sp = await searchParams;
  const all = await pipelines();
  const pipeline = all.find((p) => p.id === sp.pipeline) ?? all[0];
  const fromCall = sp.fromCall && /^[0-9a-f-]{36}$/i.test(sp.fromCall) ? sp.fromCall : null;
  if (!pipeline) redirect("/deals");
  return (
    <Shell user={u}>
      <h1>Новая сделка</h1>
      <ErrorNote code={sp.e} />
      {sp.existing && (
        <p>
          <Link href={`/contacts/${sp.existing}`}>Открыть существующий контакт</Link>
        </p>
      )}
      <form action={createDealAction} className="form" data-testid="deal-form">
        <label>
          Воронка
          <select name="pipelineId" defaultValue={pipeline.id}>
            {all.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Название сделки
          <input name="title" required minLength={2} maxLength={200} placeholder="Например, «Бочки Истра — подключение»" />
        </label>
        <div className="row">
          <label>
            Сумма, ₽
            <input name="amountRub" type="number" min={0} step={100} />
          </label>
          <label>
            Ожидаемое закрытие
            <input name="expectedClose" type="date" />
          </label>
        </div>
        <label>
          Источник
          <select name="source" defaultValue="">
            <option value="">—</option>
            {pipeline.sources.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <fieldset>
          <legend>Контакт</legend>
          <div className="row">
            <label>
              Кто это
              <select name="kind" defaultValue="person">
                <option value="person">Человек</option>
                <option value="company">Компания</option>
              </select>
            </label>
            <label>
              Имя или название
              <input name="name" required minLength={2} maxLength={200} />
            </label>
          </div>
          <div className="row">
            <label>
              Компания
              <input name="company" maxLength={200} />
            </label>
            <label>
              Должность
              <input name="position" maxLength={100} />
            </label>
          </div>
          <div className="row">
            {fromCall ? (
              <p className="muted" data-testid="from-call">
                Телефон возьмём из звонка
                <input type="hidden" name="callId" value={fromCall} />
              </p>
            ) : (
              <label>
                Рабочий телефон
                <input name="phone" inputMode="tel" maxLength={30} placeholder="+7 999 123-45-67" />
              </label>
            )}
            <label>
              Город
              <input name="city" maxLength={100} />
            </label>
          </div>
          <label>
            Рабочая почта
            <input name="email" type="email" maxLength={200} />
          </label>
          <label className="check">
            <input type="checkbox" name="consentPd" /> Есть согласие на обработку персональных данных
          </label>
          <label>
            Или основание делового контакта (откуда взят открытый контакт)
            <input name="consentNote" maxLength={300} placeholder="Например, сайт компании, страница «Контакты»" />
          </label>
          <label className="check">
            <input type="checkbox" name="consentAds" /> Есть отдельное согласие на рекламные сообщения
          </label>
          <p className="muted">Телефон и почта хранятся зашифрованными; без согласия на рекламу пишем только по существу запроса. Контакты с Авито не вносим.</p>
        </fieldset>
        <button type="submit" className="btn">
          Создать сделку
        </button>
      </form>
    </Shell>
  );
}
