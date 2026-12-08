// Нагрузка «люди выбирают баню»: главная → поиск с датами → карточка бани.
// Запуск: k6 run -e BASE=http://localhost:3100 -e BATH=<id> perf/k6/browse.js
import http from "k6/http";
import { check, sleep } from "k6";

const BASE = __ENV.BASE || "http://localhost:3100";
const BATH = __ENV.BATH || "";
const VUS = Number(__ENV.VUS || 20);

export const options = {
  scenarios: {
    browse: { executor: "ramping-vus", startVUs: 1, stages: [{ duration: "10s", target: VUS }, { duration: "30s", target: VUS }, { duration: "5s", target: 0 }] },
  },
  thresholds: {
    http_req_failed: ["rate<0.01"],
    "http_req_duration{page:main}": ["p(95)<800"],
    "http_req_duration{page:search}": ["p(95)<1500"],
    "http_req_duration{page:bath}": ["p(95)<1200"],
  },
};

function day(n, h) {
  const d = new Date(Date.now() + 3 * 3600e3 + n * 86400e3);
  return `${d.toISOString().slice(0, 10)}T${String(h).padStart(2, "0")}:00`;
}

export default function () {
  // Каждый виртуальный посетитель — со своего адреса, чтобы не упираться в ограничения частоты по IP
  const headers = { "x-forwarded-for": `198.18.${__VU % 250}.${(__ITER % 250) + 1}` };
  const n = 7 + (__VU % 20);
  const q = `addr=${encodeURIComponent("Истра, Московская обл.")}&lat=55.9196&lng=36.8642&from=${day(n, 12)}&to=${day(n + 1, 14)}`;
  check(http.get(`${BASE}/`, { headers, tags: { page: "main" } }), { "главная 200": (r) => r.status === 200 });
  sleep(1);
  check(http.get(`${BASE}/search?${q}`, { headers, tags: { page: "search" } }), { "поиск 200": (r) => r.status === 200 });
  sleep(1);
  if (BATH) check(http.get(`${BASE}/baths/${BATH}?${q}`, { headers, tags: { page: "bath" } }), { "баня 200": (r) => r.status === 200 });
  sleep(1);
}

export function handleSummary(data) {
  const m = data.metrics;
  const p = (name) => (m[name] ? Math.round(m[name].values["p(95)"]) : "—");
  const lines = [
    "### Нагрузка k6 (посетители выбирают баню)",
    `Одновременно: до ${VUS} посетителей, ${Math.round(m.iterations.values.count)} проходов, запросов ${m.http_reqs.values.count}, ошибок ${(m.http_req_failed.values.rate * 100).toFixed(2)} %`,
    "",
    "| Страница | p95, мс |",
    "|---|---|",
    `| Главная | ${p("http_req_duration{page:main}")} |`,
    `| Поиск с датами | ${p("http_req_duration{page:search}")} |`,
    `| Карточка бани | ${p("http_req_duration{page:bath}")} |`,
  ];
  return { stdout: lines.join("\n") + "\n", [`${__ENV.OUT || "."}/k6-summary.json`]: JSON.stringify(data) };
}
