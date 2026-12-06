/**
 * Новая пара ключей VAPID для пуш-уведомлений. Запуск на машине администратора:
 *   pnpm --filter @gvidon/web vapid-keys
 * Закрытый ключ — в Lockbox (WEBPUSH_PRIVATE_KEY), не в чат и не в репозиторий.
 */
import { generateVapidKeys } from "@gvidon/shared/server";

const k = generateVapidKeys();
console.log(`WEBPUSH_PUBLIC_KEY=${k.publicKey}`);
console.log(`WEBPUSH_PRIVATE_KEY=${k.privateKey}`);
