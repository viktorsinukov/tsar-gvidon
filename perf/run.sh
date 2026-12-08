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

lh "Главная" "$BASE/"
lh "Поиск" "$BASE/search?$Q"
[ -n "$BATH" ] && lh "Баня" "$BASE/baths/$BATH?$Q"
lh "Сертификаты" "$BASE/sertifikaty"

echo "" >> "$SUMMARY"
docker run --rm --network host -v "$HERE/k6:/scripts:ro" -v "$OUT:/out" -e BASE="$BASE" -e BATH="$BATH" -e OUT=/out \
  grafana/k6:latest run --quiet /scripts/browse.js >> "$SUMMARY" 2>"$OUT/k6.log" || echo "Пороги k6 не выдержаны — см. артефакт perf" >> "$SUMMARY"

# Итог — и в журнал запуска, и в отчёт GitHub Actions
echo "===== ЗАМЕРЫ СКОРОСТИ ====="
tee -a "${GITHUB_STEP_SUMMARY:-/dev/null}" < "$SUMMARY"
