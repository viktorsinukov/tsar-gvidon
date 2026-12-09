#!/usr/bin/env bash
# Замеры скорости демо-сайта в CI: Lighthouse (как на телефоне, 4G) по ключевым страницам + короткая нагрузка k6.
# Итог — таблица в отчёте GitHub Actions; полные отчёты — в артефакте.
#   bash perf/run.sh http://localhost:3100 /tmp/perf
set -uo pipefail
BASE="${1:-http://localhost:3100}"
OUT="${2:-/tmp/perf}"
mkdir -p "$OUT"
HERE="$(cd "$(dirname "$0")" && pwd)"
SUMMARY="$OUT/summary.md"
: > "$SUMMARY"

day() { date -u -d "+$1 day +3 hour" +%Y-%m-%dT"$2":00; }
Q="addr=%D0%98%D1%81%D1%82%D1%80%D0%B0&lat=55.9196&lng=36.8642&from=$(day 10 12)&to=$(day 11 14)"
BATH=$(curl -s "$BASE/" | grep -oE '/baths/[0-9a-f-]{36}' | head -1 | cut -d/ -f3)

CHROME_PATH=$(cd "$HERE/../apps/web" && node -e "console.log(require('@playwright/test').chromium.executablePath())")
export CHROME_PATH

# Lighthouse — на втором экземпляре сайта, открытом для поисковиков (SITE_INDEXABLE=1), как будет на боевом:
# иначе SEO теряет баллы за намеренный запрет индексации тестовой копии
LH="${BASE}"
if [ -z "${NO_INDEXABLE_COPY:-}" ]; then
  (cd "$HERE/../apps/web" && SITE_INDEXABLE=1 APP_ORIGIN=http://localhost:3200 nohup pnpm exec next start -p 3200 > "$OUT/indexable.log" 2>&1 &)
  for _ in $(seq 1 40); do curl -sf http://localhost:3200/api/health >/dev/null && { LH=http://localhost:3200; break; }; sleep 1; done
fi

{
  echo "### Lighthouse (телефон, медленный 4G)"
  echo ""
  echo "| Страница | Скорость | Доступность | SEO | LCP, с | CLS | TBT, мс |"
  echo "|---|---|---|---|---|---|---|"
} >> "$SUMMARY"

lh() {
  local name="$1" url="$2"
  npx -y lighthouse@12 "$url" --quiet --output=json --output-path="$OUT/lh-$name.json" \
    --only-categories=performance,accessibility,seo,best-practices \
    --chrome-flags="--headless=new --no-sandbox" >/dev/null 2>&1 || { echo "| $name | ошибка | | | | | |" >> "$SUMMARY"; return; }
  node -e '
    const r = require(process.argv[1]); const c = r.categories, a = r.audits;
    const s = (k) => Math.round((c[k]?.score ?? 0) * 100);
    console.log(`| ${process.argv[2]} | ${s("performance")} | ${s("accessibility")} | ${s("seo")} | ${(a["largest-contentful-paint"].numericValue / 1000).toFixed(1)} | ${a["cumulative-layout-shift"].numericValue.toFixed(3)} | ${Math.round(a["total-blocking-time"].numericValue)} |`);
  ' "$OUT/lh-$name.json" "$name" >> "$SUMMARY"
}

lh "Главная" "$LH/"
lh "Поиск" "$LH/search?$Q"
[ -n "$BATH" ] && lh "Баня" "$LH/baths/$BATH?$Q"
lh "Сертификаты" "$LH/sertifikaty"
lh "Корпоративы" "$LH/korporativy"

# Что именно снижает оценки (кроме скорости): проваленные проверки по каждой странице
{
  echo ""
  echo "#### Не пройдено (SEO, доступность, практики)"
  for f in "$OUT"/lh-*.json; do
    node -e '
      const r = require(process.argv[1]); const name = process.argv[1].replace(/.*lh-|\.json$/g, "");
      const bad = [];
      for (const cat of ["seo", "accessibility", "best-practices"]) for (const ref of r.categories[cat].auditRefs) {
        const a = r.audits[ref.id]; if (ref.weight > 0 && a.score !== null && a.score < 1) { const it = a.details && a.details.items && a.details.items[0]; const node = it && (it.node || (it.subItems && it.subItems.items[0] && it.subItems.items[0].relatedNode)); bad.push(`${cat}: ${a.id} — ${a.title}${node && node.snippet ? " [" + node.snippet.slice(0, 140).replace(/[|\n]/g, " ") + "]" : ""}`); }
      }
      console.log(`- ${name}: ${bad.length ? bad.join("; ") : "всё пройдено"}`);
    ' "$f"
  done
} >> "$SUMMARY"

echo "" >> "$SUMMARY"
docker run --rm --network host -v "$HERE/k6:/scripts:ro" -v "$OUT:/out" -e BASE="$BASE" -e BATH="$BATH" -e OUT=/out \
  grafana/k6:latest run --quiet /scripts/browse.js >> "$SUMMARY" 2>"$OUT/k6.log" || echo "Пороги k6 не выдержаны — см. артефакт perf" >> "$SUMMARY"

# Пик сезона: сотни посетителей и одновременные оформления заказов, затем проверка, что нет двойных бронирований
if [ -n "${PEAK:-}" ]; then
  echo "" >> "$SUMMARY"
  (cd "$HERE/../apps/web" && pnpm -s load:prep "$OUT/load.json" "${PEAK_BUY:-150}") >> "$OUT/load-prep.log" 2>&1
  # Что упирается: мгновенная загрузка процессора (100 % = одно ядро) сайтом, базой и k6 каждые 10 секунд, плюс ответ /api/health (без базы)
  ( for _ in $(seq 1 10); do sleep 10
      echo "$(date +%T) health=$(curl -s -o /dev/null -w '%{time_total}' "$BASE/api/health")s $(top -b -n 1 -o %CPU | sed -n '8,12p' | awk '{printf "%s:%s%% ", $12, $9}')"
    done ) > "$OUT/peak-cpu.log" 2>&1 &
  SAMPLER=$!
  docker run --rm --network host -v "$HERE/k6:/scripts:ro" -v "$OUT:/out" -e BASE="$BASE" -e DATA=/out/load.json -e OUT=/out \
    -e BROWSE="${PEAK_BROWSE:-300}" -e BUY="${PEAK_BUY:-150}" \
    grafana/k6:latest run --quiet /scripts/checkout.js >> "$SUMMARY" 2>"$OUT/k6-checkout.log" || echo "Пороги нагрузки «пик сезона» не выдержаны" >> "$SUMMARY"
  wait "$SAMPLER" 2>/dev/null
  { echo ""; echo "Загрузка во время пика:"; echo '```'; cat "$OUT/peak-cpu.log"; echo '```'; } >> "$SUMMARY"
  grep -m5 "оформление:" "$OUT/k6-checkout.log" >> "$SUMMARY" || true
  if [ -n "${SERVER_LOG:-}" ] && [ -f "$SERVER_LOG" ]; then
    { echo "Ошибки сервера (по видам):"; echo '```'; grep -oE "(Prisma[A-Za-z]*Error|P[0-9]{4}|Timed out[^.]*|Error: [^(]{0,80})" "$SERVER_LOG" | sort | uniq -c | sort -rn | head -8; echo '```'; } >> "$SUMMARY"
  fi
  (cd "$HERE/../apps/web" && pnpm -s load:prep verify) >> "$SUMMARY" 2>&1 || echo "**ВНИМАНИЕ: найдены двойные бронирования**" >> "$SUMMARY"
  tail -3 "$OUT/load-prep.log" >> "$SUMMARY"
fi

# Итог — и в журнал запуска, и в отчёт GitHub Actions
echo "===== ЗАМЕРЫ СКОРОСТИ ====="
tee -a "${GITHUB_STEP_SUMMARY:-/dev/null}" < "$SUMMARY"
