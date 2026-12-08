"use client";

import { useRouter } from "next/navigation";
import { Fragment, useRef, useState } from "react";
import { api } from "@/components/ui";
import { rub } from "@/lib/format";

interface PackItem {
  key: string;
  name: string;
  note: string;
  qty: string;
}
interface PackGroup {
  key: string;
  title: string;
  note: string;
  hot: boolean;
  items: PackItem[];
}
interface Leg {
  kind: "delivery" | "pickup";
  when: string;
  route: string;
  amount: number;
  who: string;
  portal: string | null;
  locked: boolean;
}
export interface OrderRow {
  id: string;
  number: number;
  bath: string;
  dates: string;
  addr: string;
  extras: string;
  status: string;
  pill: string;
  sum: string;
  when: string;
  legs: Leg[];
  legsPaid: number;
  groups: PackGroup[];
  checked: string[];
  ready: boolean;
  readonly: boolean;
}

const ERR: Record<string, string> = { trip: "Водитель портала уже взял это плечо — снять нельзя.", bad_driver: "Такого водителя нет.", wrong_status: "Для самовывоза водитель не нужен." };

/** Таблица заявок (прототип 5.3) с раскрывающимся листом сборки и выбором, кто везёт. */
export function OrdersTable({ rows, drivers, initialOpen }: { rows: OrderRow[]; drivers: { id: string; name: string; onDuty: boolean }[]; initialOpen: string | null }) {
  const router = useRouter();
  const [open, setOpen] = useState<string | null>(initialOpen);
  const [state, setState] = useState<Record<string, { checked: string[]; ready: boolean }>>(() => Object.fromEntries(rows.map((r) => [r.id, { checked: r.checked, ready: r.ready }])));
  const [err, setErr] = useState<string | null>(null);

  // Отметки уходят на сервер строго по очереди — в том порядке, в каком их нажали
  const queue = useRef<Promise<void>>(Promise.resolve());
  function patch(id: string, body: Record<string, unknown>, refresh = false) {
    queue.current = queue.current.then(async () => {
      const r = await api<{ error?: string }>(`/api/owner/orders/${id}/packing`, "PATCH", body);
      setErr(r.ok ? null : (ERR[r.data.error ?? ""] ?? "Не получилось сохранить."));
      if (refresh || !r.ok) router.refresh();
    });
    return queue.current;
  }

  const th = { textAlign: "left", font: "800 11px var(--font-manrope)", letterSpacing: ".1em", color: "#5a4a3c", padding: "8px 10px" } as const;
  return (
    <div className="card" style={{ padding: "8px 16px 16px", gap: 0 }}>
      {err && (
        <p role="alert" style={{ margin: "8px 0", color: "#8a2c2c", fontWeight: 700 }}>
          {err}
        </p>
      )}
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", minWidth: "860px", borderCollapse: "collapse", fontSize: "14px" }} data-testid="all-orders">
          <thead>
            <tr>
              <th style={th}>№</th>
              <th style={th}>БАНЯ</th>
              <th style={th}>ДАТЫ</th>
              <th style={th}>АДРЕС</th>
              <th style={th}>ДОПЫ</th>
              <th style={th}>СТАТУС</th>
              <th style={{ ...th, textAlign: "right" }}>ВАМ</th>
              <th style={th} />
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const isOpen = open === r.id;
              const st = state[r.id] ?? { checked: [], ready: false };
              const total = r.groups.reduce((a, g) => a + g.items.length, 0);
              const done = r.groups.reduce((a, g) => a + g.items.filter((i) => st.checked.includes(i.key)).length, 0);
              const full = total > 0 && done === total;
              const td = { padding: "14px 10px", borderTop: "1px solid #e6e0d6", background: isOpen ? "#ffffff" : "transparent", verticalAlign: "middle" } as const;
              return (
                <Fragment key={r.id}>
                  <tr data-testid="order-row">
                    <td style={{ ...td, fontWeight: 800 }}>
                      <a href={`/owner/orders/${r.id}`} style={{ textDecoration: "none" }}>
                        {r.number}
                      </a>
                    </td>
                    <td style={td}>{r.bath}</td>
                    <td style={td}>{r.dates}</td>
                    <td style={td}>{r.addr}</td>
                    <td style={{ ...td, maxWidth: "200px" }}>{r.extras}</td>
                    <td style={td}>
                      <span className={`pill ${r.pill}`}>{r.status}</span>
                    </td>
                    <td style={{ ...td, textAlign: "right", fontWeight: 800, whiteSpace: "nowrap" }}>{r.sum}</td>
                    <td style={{ ...td, width: "44px" }}>
                      <button type="button" aria-expanded={isOpen} aria-label={`${isOpen ? "Свернуть" : "Раскрыть"} заказ ${r.number}`} onClick={() => setOpen(isOpen ? null : r.id)} style={{ width: "28px", height: "28px", borderRadius: "8px", border: "1.5px solid #e6e0d6", background: isOpen ? "#15263b" : "#ffffff", color: isOpen ? "#ffffff" : "#15263b", fontWeight: 800, cursor: "pointer" }}>
                        {isOpen ? "−" : "+"}
                      </button>
                    </td>
                  </tr>
                  {isOpen && (
                    <tr>
                      <td colSpan={8} style={{ padding: "0 0 16px", background: "#ffffff" }} data-testid={`packing-${r.number}`}>
                        <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "12px", padding: "12px", borderRadius: "12px", border: "1px solid #e6e0d6" }}>
                            <div style={{ flex: "1 1 300px", display: "flex", flexDirection: "column" }}>
                              <strong style={{ fontSize: "16px" }}>
                                Заказ {r.number} · {r.when}
                              </strong>
                              <span className="muted" style={{ fontSize: "12px" }}>
                                Список видите только вы — клиент его не видит. Отмечайте, что положили.
                              </span>
                            </div>
                            <div style={{ flex: "0 1 180px", height: "8px", borderRadius: "4px", background: "#e6e0d6", overflow: "hidden" }}>
                              <div style={{ width: total ? `${Math.round((done / total) * 100)}%` : "0%", height: "100%", background: full ? "#3e6a4a" : "#c9962f" }} />
                            </div>
                            <strong style={{ fontSize: "16px" }} data-testid="packing-count">
                              {done} из {total}
                            </strong>
                          </div>

                          {r.legs.length > 0 && (
                            <div style={{ display: "flex", flexDirection: "column", gap: "6px", padding: "10px 12px", borderRadius: "12px", border: "1px solid #e6e0d6" }} aria-label="Логистика">
                              <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: "8px" }}>
                                <span className="tag" style={{ color: "#15263b" }}>
                                  ЛОГИСТИКА · КТО ВЕЗЁТ
                                </span>
                                <span style={{ fontSize: "12px", color: "#5a4a3c" }}>Доставка и забор оплачены клиентом: {rub(r.legsPaid)}</span>
                              </div>
                              {r.legs.map((l) => (
                                <div key={l.kind} style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "10px", padding: "8px 0", borderTop: "1px solid #f6f3ee" }}>
                                  <strong style={{ minWidth: "80px" }}>{l.kind === "delivery" ? "Доставка" : "Забор"}</strong>
                                  <span style={{ flex: "1 1 260px", fontSize: "14px" }}>
                                    <b>{l.when}</b> <span className="muted">· {l.route}</span>
                                  </span>
                                  <strong style={{ fontSize: "14px" }}>{rub(l.amount)}</strong>
                                  <select
                                    aria-label={`${l.kind === "delivery" ? "Кто везёт" : "Кто забирает"}: заказ ${r.number}`}
                                    value={l.who}
                                    disabled={l.locked || r.readonly}
                                    onChange={(e) => void patch(r.id, { [l.kind === "delivery" ? "deliveryBy" : "pickupBy"]: e.target.value }, true)}
                                    style={{ minHeight: "44px", minWidth: "220px", padding: "0 10px", borderRadius: "12px", border: `1.5px solid ${l.who === "portal" ? "#c9962f" : "#e6e0d6"}`, background: l.who === "portal" ? "#fbf3e0" : "#ffffff", font: "700 14px var(--font-manrope)", color: "#15263b" }}
                                  >
                                    <option value="self">{l.kind === "delivery" ? "Отвезу сам" : "Заберу сам"}</option>
                                    {drivers.length > 0 && (
                                      <optgroup label="Свои водители">
                                        {drivers.map((d) => (
                                          <option key={d.id} value={d.id}>
                                            {l.kind === "delivery" ? "Везёт" : "Забирает"}: {d.name}
                                            {d.onDuty ? "" : " (выходной)"}
                                          </option>
                                        ))}
                                      </optgroup>
                                    )}
                                    <optgroup label="Портал">
                                      <option value="portal">🔍 Водитель портала за {rub(l.amount)}</option>
                                    </optgroup>
                                  </select>
                                  {l.portal && (
                                    <span className={l.portal.startsWith("Назначен") ? "pill ok" : "pill wait"} data-testid="portal-status">
                                      {l.portal}
                                    </span>
                                  )}
                                </div>
                              ))}
                              {r.legs.some((l) => l.who === "portal") && (
                                <span style={{ fontSize: "12px", color: "#5a4a3c" }}>
                                  Ищем водителя за сумму, которую оплатил клиент — вы ничего не доплачиваете. Встречные цены водителей —{" "}
                                  <a href={`/owner/orders/${r.id}`} style={{ fontWeight: 700 }}>
                                    в карточке заказа
                                  </a>
                                  .
                                </span>
                              )}
                            </div>
                          )}

                          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(300px, 100%), 1fr))", gap: "8px", alignItems: "start" }}>
                            {r.groups.map((g) => {
                              const gd = g.items.filter((i) => st.checked.includes(i.key)).length;
                              return (
                                <section key={g.key} style={{ display: "flex", flexDirection: "column", gap: "4px", padding: "10px 12px", borderRadius: "12px", background: g.hot ? "#fbf3e0" : "#ffffff", border: `1.5px solid ${g.hot ? "#c9962f" : "#e6e0d6"}` }} aria-label={g.title}>
                                  <div style={{ display: "flex", justifyContent: "space-between", gap: "8px" }}>
                                    <span style={{ font: "800 11px var(--font-manrope)", letterSpacing: ".1em", color: g.hot ? "#7b3f22" : "#5a4a3c" }}>{g.title}</span>
                                    {g.items.length > 0 && (
                                      <span style={{ fontSize: "12px", color: "#5a4a3c" }}>
                                        {gd} / {g.items.length}
                                      </span>
                                    )}
                                  </div>
                                  {g.note && <span style={{ fontSize: "12px", color: "#5a4a3c" }}>{g.note}</span>}
                                  {g.items.map((it) => {
                                    const on = st.checked.includes(it.key);
                                    return (
                                      <label key={it.key} style={{ display: "flex", alignItems: "center", gap: "8px", minHeight: "26px", fontSize: "14px", cursor: r.readonly ? "default" : "pointer" }}>
                                        <input
                                          type="checkbox"
                                          checked={on}
                                          disabled={r.readonly}
                                          onChange={() => {
                                            setState((s) => ({ ...s, [r.id]: { ...st, checked: on ? st.checked.filter((k) => k !== it.key) : [...st.checked, it.key] } }));
                                            void patch(r.id, { toggle: it.key });
                                          }}
                                          style={{ width: "18px", height: "18px", margin: 0, accentColor: "#3e6a4a" }}
                                        />
                                        <span style={{ flex: 1, textDecoration: on ? "line-through" : "none", color: on ? "#6f6a64" : "#15263b" }}>
                                          <b>{it.name}</b> {it.note && <span style={{ fontSize: "11px", color: "#6f6a64" }}>{it.note}</span>}
                                        </span>
                                        <strong style={{ fontSize: "12px", whiteSpace: "nowrap" }}>{it.qty}</strong>
                                      </label>
                                    );
                                  })}
                                </section>
                              );
                            })}
                          </div>

                          {!r.readonly && total > 0 && (
                            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "10px" }}>
                              <button
                                type="button"
                                disabled={!full && !st.ready}
                                onClick={() => {
                                  setState((s) => ({ ...s, [r.id]: { ...st, ready: !st.ready } }));
                                  void patch(r.id, { ready: !st.ready });
                                }}
                                style={{ minHeight: "44px", padding: "0 18px", borderRadius: "12px", border: 0, background: st.ready ? "#e5f4e4" : full ? "#c9962f" : "#e6e0d6", color: st.ready ? "#2f5a3a" : full ? "#15263b" : "#5a4a3c", font: "800 14px var(--font-manrope)", cursor: full ? "pointer" : "default" }}
                                data-testid="packing-ready"
                              >
                                {st.ready ? "✓ Собрано — готово к отправке" : full ? "Всё собрано — отметить готовым" : `Собрано ${done} из ${total}`}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setState((s) => ({ ...s, [r.id]: { ...st, checked: r.groups.flatMap((g) => g.items.map((i) => i.key)) } }));
                                  void patch(r.id, { all: true });
                                }}
                                className="pbtn line"
                              >
                                Отметить всё
                              </button>
                              <button type="button" onClick={() => window.print()} style={{ border: 0, background: "transparent", textDecoration: "underline", font: "700 14px var(--font-manrope)", color: "#15263b", cursor: "pointer" }}>
                                Распечатать лист сборки
                              </button>
                              <span style={{ marginLeft: "auto", fontSize: "14px", color: "#5a4a3c" }}>Водитель увидит этот же список при погрузке</span>
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
