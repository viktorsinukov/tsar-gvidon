#!/usr/bin/env bash
# Архив для независимого хранилища: полная копия репозитория (все ветки и история) + docs/,
# зашифрованная паролем BACKUP_PASSPHRASE (AES-256). Пароль в журнал не печатается.
#   BACKUP_PASSPHRASE=… bash infra/backup/pack.sh <папка-результата>
# Результат: gvidon-<дата>.tar.gpg и gvidon-<дата>.tar.gpg.sha256
set -euo pipefail
: "${BACKUP_PASSPHRASE:?нужен пароль архива}"
OUT="${1:?папка для архива}"
mkdir -p "$OUT"
STAMP=$(date -u +%Y%m%dT%H%MZ)
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT

# Полная копия репозитория одним файлом; git проверяет её целостность
git bundle create "$WORK/repo.bundle" --all 2>/dev/null
git bundle verify "$WORK/repo.bundle" >/dev/null 2>&1
cp -R docs "$WORK/docs"
{
  echo "created_utc=$STAMP"
  echo "commit=$(git rev-parse HEAD)"
  echo "branches=$(git for-each-ref --format='%(refname:short)' refs/heads refs/remotes | wc -l | tr -d ' ')"
} > "$WORK/MANIFEST.txt"

NAME="gvidon-$STAMP.tar.gpg"
tar -C "$WORK" -cf - repo.bundle docs MANIFEST.txt |
  gpg --batch --yes --quiet --symmetric --cipher-algo AES256 --pinentry-mode loopback \
      --passphrase-fd 3 -o "$OUT/$NAME" 3<<<"$BACKUP_PASSPHRASE"
(cd "$OUT" && sha256sum "$NAME" > "$NAME.sha256")
echo "$OUT/$NAME"
