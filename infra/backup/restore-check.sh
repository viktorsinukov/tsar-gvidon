#!/usr/bin/env bash
# Проверка резервной копии базы: раз в месяц восстановить последний бэкап во временный кластер,
# убедиться, что данные на месте, и удалить кластер. Бэкап, который ни разу не восстанавливали, — не бэкап.
#   YC_FOLDER_ID=… CLUSTER_ID=… SUBNET_ID=… NETWORK_ID=… DB_PASSWORD=… bash infra/backup/restore-check.sh
# DB_PASSWORD — пароль пользователя gvidon (из Lockbox, DATABASE_URL); в журнал не печатается.
set -euo pipefail
: "${CLUSTER_ID:?}" "${SUBNET_ID:?}" "${NETWORK_ID:?}" "${DB_PASSWORD:?}"
NAME="gvidon-restore-check-$(date -u +%Y%m%d%H%M)"
ZONE="${ZONE:-ru-central1-a}"

BACKUP=$(yc managed-postgresql backup list --format json | jq -r --arg c "$CLUSTER_ID" '[.[] | select(.source_cluster_id == $c)] | sort_by(.created_at) | last | .id')
[ -n "$BACKUP" ] && [ "$BACKUP" != "null" ] || { echo "Бэкапов кластера нет"; exit 1; }
echo "Восстанавливаю бэкап $BACKUP во временный кластер $NAME (около 15–30 минут)…"

cleanup() { yc managed-postgresql cluster delete --name "$NAME" --async >/dev/null 2>&1 || true; }
trap cleanup EXIT

yc managed-postgresql cluster restore \
  --backup-id "$BACKUP" --name "$NAME" --environment prestable \
  --network-id "$NETWORK_ID" --resource-preset s3-c2-m8 --disk-size 20 --disk-type network-ssd \
  --host "zone-id=${ZONE},subnet-id=${SUBNET_ID}" >/dev/null

HOST=$(yc managed-postgresql cluster list-hosts --cluster-name "$NAME" --format json | jq -r '.[0].name')
export PGPASSWORD="$DB_PASSWORD"
q() { psql "host=$HOST port=6432 dbname=gvidon user=gvidon sslmode=require" -At -c "$1"; }

USERS=$(q "SELECT count(*) FROM users")
ORDERS=$(q "SELECT count(*) FROM orders")
LAST=$(q "SELECT coalesce(max(created_at)::text, '—') FROM orders")
MIGR=$(q "SELECT count(*) FROM _prisma_migrations WHERE finished_at IS NOT NULL")
echo "Пользователей: $USERS · заказов: $ORDERS · последний заказ: $LAST · миграций: $MIGR"
[ "$MIGR" -gt 0 ] || { echo "В восстановленной базе нет схемы — бэкап негоден"; exit 1; }
echo "Бэкап восстанавливается. Временный кластер удаляется."
