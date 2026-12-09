// Нагрузка «пик сезона»: сотни посетителей выбирают баню, часть из них одновременно оформляет заказы.
// Подготовка: pnpm --filter @gvidon/web load:prep /tmp/perf/load.json 500 (клиенты с сессиями + бани)
// Запуск: k6 run -e BASE=http://localhost:3100 -e DATA=/out/load.json -e BROWSE=300 -e BUY=150 perf/k6/checkout.js
import http from "k6/http";
import { check, sleep } from "k6";
import { Counter, Trend } from "k6/metrics";
import { SharedArray } from "k6/data";

const BASE = __ENV.BASE || "http://localhost:3100";
const BROWSE = Number(__ENV.BROWSE || 300);
const BUY = Number(__ENV.BUY || 150);
const data = new SharedArray("load", () => [JSON.parse(open(__ENV.DATA || "/out/load.json"))]);
const { tokens, baths } = data[0];

const created = new Counter("checkout_created");
const taken = new Counter("checkout_dates_taken");
const limited = new Counter("checkout_limit");
const other = new Counter("checkout_other");
const serverErrors = new Counter("server_errors");
const checkoutTime = new Trend("checkout_duration", true);

const ramp = (target) => ({ executor: "ramping-vus", startVUs: 0, stages: [{ duration: "20s", target }, { duration: "60s", target }, { duration: "10s", target: 0 }], gracefulRampDown: "10s" });
export const options = {
  scenarios: { browse: { ...ramp(BROWSE), exec: "browse" }, buy: { ...ramp(BUY), exec: "buy" } },
  // В CI весь пик идёт в ОДИН процесс сайта на общей машине с базой и k6 — время ответа здесь показывает предел
  // одного экземпляра, а не боевого сайта (там экземпляры добавляются автоматически). Проваливают прогон только
  // ошибки сервера; задержки — для сравнения между прогонами.
  thresholds: {
    server_errors: ["count<1"],
    "http_req_duration{page:main}": ["p(95)>=0"],
    "http_req_duration{page:search}": ["p(95)>=0"],
    "http_req_duration{page:bath}": ["p(95)>=0"],
  },
};

/** Дата по Москве через n дней, час h — в ISO со смещением +03:00 */
function msk(n, h) {
  const d = new Date(Date.now() + 3 * 3600e3 + n * 86400e3);
  return `${d.toISOString().slice(0, 10)}T${String(h).padStart(2, "0")}:00:00+03:00`;
}
const ip = () => `198.18.${__VU % 250}.${(__ITER % 250) + 1}`;
function track(r) {
  if (r.status >= 500 || r.status === 0) serverErrors.add(1, { status: String(r.status) });
}

export function browse() {
  const headers = { "x-forwarded-for": ip() };
  const n = 7 + (__VU % 60);
  const b = baths[__VU % baths.length];
  const q = `addr=${encodeURIComponent("Адрес")}&lat=${b.lat}&lng=${b.lng}&from=${msk(n, 12).slice(0, 16)}&to=${msk(n + 1, 14).slice(0, 16)}`;
  let r = http.get(`${BASE}/`, { headers, tags: { page: "main" } });
  track(r); check(r, { "главная 200": (x) => x.status === 200 });
  sleep(1 + Math.random() * 2);
  r = http.get(`${BASE}/search?${q}`, { headers, tags: { page: "search" } });
  track(r); check(r, { "поиск 200": (x) => x.status === 200 });
  sleep(1 + Math.random() * 2);
  r = http.get(`${BASE}/baths/${b.id}?${q}`, { headers, tags: { page: "bath" } });
  track(r); check(r, { "баня 200": (x) => x.status === 200 });
  sleep(2 + Math.random() * 3);
}

export function buy() {
  const token = tokens[(__VU - 1) % tokens.length];
  const headers = { "x-forwarded-for": ip(), cookie: `__Host-gv_session=${token}`, origin: BASE, "content-type": "application/json" };
  // Даты разбросаны на четыре месяца, но бань мало — часть покупателей нарочно сталкивается на одной бане и дате
  const b = baths[Math.floor(Math.random() * baths.length)];
  const n = 10 + Math.floor(Math.random() * 120);
  let r = http.get(`${BASE}/baths/${b.id}`, { headers, tags: { page: "bath" } });
  track(r);
  sleep(2 + Math.random() * 3);
  const body = { bathId: b.id, deliveryAt: msk(n, 12), pickupAt: msk(n + 1, 12), selfPickup: false, address: { text: "Адрес доставки", lat: b.lat, lng: b.lng }, extras: [], method: "card", consent: true };
  r = http.post(`${BASE}/api/checkout`, JSON.stringify(body), { headers, tags: { page: "checkout" } });
  track(r);
  checkoutTime.add(r.timings.duration);
  let err = "";
  try { err = r.json("error") || ""; } catch (_) { err = ""; }
  // 201 — заказ создан; 409 — даты уже заняты (кто-то успел раньше); 429 — у клиента 5 неоплаченных заявок
  if (r.status === 200 || r.status === 201) created.add(1);
  else if (r.status === 409) taken.add(1);
  else if (r.status === 429) limited.add(1);
  else {
    other.add(1);
    if (__ITER < 2) console.warn(`оформление: ${r.status} ${err}`);
  }
  check(r, { "оформление без ошибки сервера": (x) => x.status > 0 && x.status < 500 });
  sleep(3 + Math.random() * 4);
}

export function handleSummary(d) {
  const m = d.metrics;
  const p = (name) => (m[name] ? Math.round(m[name].values["p(95)"]) : "—");
  const c = (name) => (m[name] ? m[name].values.count : 0);
  const results = [`создано ${c("checkout_created")}`, `даты уже заняты ${c("checkout_dates_taken")}`, `лимит заявок ${c("checkout_limit")}`, `прочие отказы ${c("checkout_other")}`];
  const lines = [
    "### Нагрузка «пик сезона» (k6)",
    `Одновременно: до ${BROWSE} выбирают + до ${BUY} оформляют = ${BROWSE + BUY} посетителей; запросов ${m.http_reqs.values.count} (${m.http_reqs.values.rate.toFixed(0)} в секунду); ошибок сервера (5xx/обрыв): ${m.server_errors ? m.server_errors.values.count : 0}`,
    `Оформления: ${results.join(", ")}`,
    "",
    "| Действие | p95, мс |",
    "|---|---|",
    `| Главная | ${p("http_req_duration{page:main}")} |`,
    `| Поиск с датами | ${p("http_req_duration{page:search}")} |`,
    `| Карточка бани | ${p("http_req_duration{page:bath}")} |`,
    `| Оформление заказа | ${p("checkout_duration")} |`,
  ];
  return { stdout: lines.join("\n") + "\n", [`${__ENV.OUT || "."}/k6-checkout.json`]: JSON.stringify(d) };
}
