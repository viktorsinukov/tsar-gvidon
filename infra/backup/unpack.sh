#!/usr/bin/env bash
# Восстановление из архива: проверка суммы, расшифровка, распаковка и клон репозитория.
#   BACKUP_PASSPHRASE=… bash infra/backup/unpack.sh gvidon-<дата>.tar.gpg <папка>
# Нужны только git, gpg и tar — GitHub не нужен.
set -euo pipefail
: "${BACKUP_PASSPHRASE:?нужен пароль архива}"
ARCHIVE="${1:?файл архива}"
DEST="${2:?папка для восстановления}"
if [ -f "$ARCHIVE.sha256" ]; then
  (cd "$(dirname "$ARCHIVE")" && sha256sum -c --quiet "$(basename "$ARCHIVE").sha256")
fi
mkdir -p "$DEST"
gpg --batch --quiet --decrypt --pinentry-mode loopback --passphrase-fd 3 "$ARCHIVE" 3<<<"$BACKUP_PASSPHRASE" |
  tar -C "$DEST" -xf -
git bundle verify "$DEST/repo.bundle" >/dev/null 2>&1
git clone --quiet "$DEST/repo.bundle" "$DEST/tsar-gvidon"
cat "$DEST/MANIFEST.txt"
echo "Восстановлено: $DEST/tsar-gvidon (код) и $DEST/docs (документы)"
