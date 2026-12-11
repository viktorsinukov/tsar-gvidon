import type { Metadata } from "next";
import { CHECKLIST, sanitizeChecklist, type ChecklistGroup } from "@gvidon/shared";
import { requestsForBather, requireBather, viewHealthAsBather } from "@/server/bathers";
import { dayMon, hm, rub } from "@/lib/format";
import { OfferForm } from "./OfferForm";

export const metadata: Metadata = { title: "Заявки на парение" };

function plural(n: number, one: string, few: string, many: string) {
  const m10 = n % 10;
  const m100 = n % 100;
  return m10 === 1 && m100 !== 11 ? one : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? few : many;
}

const HEALTH_ROWS: [string, string][] = [
  ["heart", "Сердце, давление"],
  ["pregnancy", "Беременность"],
  ["allergy", "Аллергия: травы, масла, мёд, веники"],
  ["ill", "Температура, простуда сейчас"],
  ["experience", "Опыт парения"],
];

/** Прототип «10.1 Заявки»: новые заявки рядом, отправленные предложения, принятые; детали и своя цена. */
export default async function MasterRequests({ searchParams }: { searchParams: Promise<{ f?: string; r?: string }> }) {
  const b = await requireBather();
  if (!b) return null;
  const sp = await searchParams;
  const all = await requestsForBather(b.session.userId, b.profile);
  const tabs = [
    { id: "new", label: "Новые", has: (x: (typeof all)[number]) => x.r.status === "open" && (!x.mine || x.mine.status === "withdrawn" || x.mine.status === "rejected") },
    { id: "sent", label: "Отправлено предложений", has: (x: (typeof all)[number]) => x.mine?.status === "pending" },
    { id: "won", label: "Приняты", has: (x: (typeof all)[number]) => x.mine?.status === "accepted" },
  ];
  const tab = tabs.find((t) => t.id === sp.f) ?? tabs[0]!;
  const list = all.filter(tab.has);
  // Выбранная заявка остаётся открытой, даже когда после предложения или отзыва она переходит в другую вкладку
  const cur = all.find((x) => x.r.id === sp.r) ?? list[0] ?? null;
  const checklist = cur?.order ? sanitizeChecklist(cur.order.bath.checklist) : {};
  const bathFacts = cur?.order
    ? (Object.entries(checklist) as [ChecklistGroup, Record<string, string>][]).flatMap(([g, items]) => Object.entries(items).map(([k, v]) => `${(CHECKLIST[g].items as Record<string, string>)[k] ?? k}${v ? ` ${v}` : ""}`.toLowerCase())).slice(0, 6)
    : [];
  // Анкету видит только выбранный мастер; каждый показ записывается в журнал
  const health = cur && cur.mine?.status === "accepted" ? await viewHealthAsBather(cur.r.id, b.session.userId) : [];
  const hasHealth = Boolean(cur?.r.healthForm);
  const q = (patch: { f?: string; r?: string }) => `/master/requests?${new URLSearchParams({ f: patch.f ?? tab.id, ...(patch.r ? { r: patch.r } : {}) }).toString()}`;

  return (
    <>
      <h1 className="ch">Заявки</h1>
      <nav style={{ display: "flex", flexWrap: "wrap", gap: "8px" }} aria-label="Заявки">
        {tabs.map((t) => {
          const n = all.filter(t.has).length;
          const on = t.id === tab.id;
          return (
            <a key={t.id} href={q({ f: t.id })} className={on ? "pill navy" : "pill"} style={{ textDecoration: "none", color: on ? "#f3e9d8" : "#15263b" }}>
              {t.label}
              {n ? ` · ${n}` : ""}
            </a>
          );
        })}
      </nav>
      {list.length === 0 && !cur ? (
        <p className="muted">{tab.id === "new" ? "Новых заявок рядом нет. Проверьте, что вы «На линии», радиус и дни работы в анкете." : "Здесь пока пусто."}</p>
      ) : (
        <div style={{ display: "flex", flexWrap: "wrap", gap: "16px", alignItems: "flex-start" }}>
          <ul style={{ flex: "1 1 300px", maxWidth: "420px", listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: "8px" }} data-testid="master-requests">
            {list.map((x) => {
              const on = cur?.r.id === x.r.id;
              return (
                <li key={x.r.id}>
                  <a href={q({ r: x.r.id })} style={{ display: "flex", flexDirection: "column", gap: "4px", padding: "12px 14px", borderRadius: "12px", background: on ? "#ffffff" : "#f6f3ee", border: `1.5px solid ${on ? "#c9962f" : "transparent"}`, textDecoration: "none" }}>
                    <span style={{ display: "flex", justifyContent: "space-between", gap: "8px" }}>
                      <strong>
                        {dayMon(x.r.at)} · {hm(x.r.at)}
                      </strong>
                      <span className={x.mine?.status === "accepted" ? "pill ok" : x.mine ? "pill wait" : "pill"}>{x.mine?.status === "accepted" ? "принята" : x.mine ? `отправлено · ${rub(x.mine.price)}` : "новая"}</span>
                    </span>
                    <span style={{ fontSize: "14px" }}>
                      {x.r.hours} ч · {x.r.adults} {plural(x.r.adults, "взрослый", "взрослых", "взрослых")}
                      {x.r.kids ? `, ${x.r.kids} дет.` : ""} · {x.r.place}
                      {x.km !== null ? `, ${Math.round(x.km)} км` : ""}
                    </span>
                    <span className="muted" style={{ fontSize: "12px" }}>
                      ответить до {dayMon(x.r.expiresAt)} · {x.others ? `уже ${x.others} ${plural(x.others, "предложение", "предложения", "предложений")}` : "предложений пока нет"}
                    </span>
                  </a>
                </li>
              );
            })}
          </ul>
          {cur && (
            <div style={{ flex: "2 1 420px", minWidth: 0, display: "flex", flexDirection: "column", gap: "14px" }} data-testid="master-request">
              <section className="card">
                <h2>Заявка к заказу бани · {dayMon(cur.r.at)}</h2>
                <span className="muted" style={{ fontSize: "14px" }}>
                  клиент {cur.client?.split(/\s+/)[0] ?? "гость"} · заказ {cur.order?.number}
                </span>
                <div className="grid4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(150px, 100%), 1fr))" }}>
                  {(
                    [
                      ["КОГДА", `${dayMon(cur.r.at)}, ${hm(cur.r.at)}`, `баня прогреется к ${hm(cur.r.at)}`],
                      ["СКОЛЬКО", `${cur.r.hours} ${plural(cur.r.hours, "час", "часа", "часов")}`, "вся компания"],
                      ["ГОСТИ", `${cur.r.adults} ${plural(cur.r.adults, "взрослый", "взрослых", "взрослых")}`, cur.r.kids ? `детей: ${cur.r.kids}` : "детей нет"],
                      ["ГДЕ", `${cur.r.place}${cur.km !== null ? ` · ${Math.round(cur.km)} км` : ""}`, cur.mine?.status === "accepted" ? (cur.order?.addressText ?? "") : "точный адрес — после выбора"],
                    ] as const
                  ).map(([k, v, sub]) => (
                    <div key={k} style={{ display: "flex", flexDirection: "column", gap: "2px", padding: "10px 12px", borderRadius: "12px", background: "#ffffff" }}>
                      <span className="tag">{k}</span>
                      <strong>{v}</strong>
                      <span className="muted" style={{ fontSize: "12px" }}>
                        {sub}
                      </span>
                    </div>
                  ))}
                </div>
                {cur.order && (
                  <p style={{ margin: 0, fontSize: "14px" }}>
                    <b>Баня:</b> {cur.order.bath.title}
                    {bathFacts.length ? ` · ${bathFacts.join(", ")}` : ""}
                    {cur.order.lines.length ? (
                      <>
                        {" · "}
                        <b>Есть у клиента:</b> {cur.order.lines.map((l) => l.title.toLowerCase()).join(", ")}
                      </>
                    ) : null}
                  </p>
                )}
              </section>
              <section style={{ display: "flex", flexDirection: "column", gap: "8px", padding: "16px 20px", borderRadius: "12px", background: "#fbebeb", border: "1.5px dashed #e4a5a5" }} aria-label="Анкета здоровья гостей">
                <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: "8px" }}>
                  <strong style={{ fontSize: "16px" }}>Анкета здоровья гостей</strong>
                  <span className="pill bad">черновик · вопросы утверждаются</span>
                </div>
                {health.length ? (
                  <div style={{ overflowX: "auto", background: "#ffffff", borderRadius: "12px" }}>
                    <table className="t" style={{ minWidth: "560px" }} data-testid="master-health">
                      <thead>
                        <tr>
                          <th>Вопрос</th>
                          {health.map((g, i) => (
                            <th key={i}>
                              {g.name}
                              {g.age ? ` · ${g.age}` : ""}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {HEALTH_ROWS.map(([k, t]) => (
                          <tr key={k}>
                            <td>{t}</td>
                            {health.map((g, i) => (
                              <td key={i}>{(g as unknown as Record<string, string>)[k] || "—"}</td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <span style={{ fontSize: "14px" }}>{hasHealth ? "Анкета заполнена ✓ — откроется, когда клиент выберет вас." : "Клиент ещё не заполнил анкету."}</span>
                )}
                <span className="muted" style={{ fontSize: "12px" }}>
                  Данные о здоровье видит только выбранный мастер; каждый просмотр записывается. Анкета удаляется после визита.
                </span>
              </section>
              <OfferForm requestId={cur.r.id} offerId={cur.mine?.id ?? null} status={cur.mine?.status ?? null} initial={{ price: cur.mine ? Math.round(cur.mine.price / 100) : Math.max(2500, cur.r.hours * 2500), includes: cur.mine?.includes.join(". ") ?? `${cur.r.hours} ${plural(cur.r.hours, "час", "часа", "часов")}, вся компания. Классическое парение каждому. ${b.profile.brings.slice(0, 2).join(". ")}`, message: cur.mine?.message ?? `Приеду к ${hm(cur.r.at)}, когда баня прогреется.` }} />
            </div>
          )}
        </div>
      )}
    </>
  );
}
