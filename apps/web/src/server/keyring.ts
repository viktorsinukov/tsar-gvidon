import "server-only";
import { parseKeyring, type Keyring } from "@gvidon/shared/server";
import { env } from "./env";

let ring: Keyring | undefined;

/** Ключи шифрования полей. В облаке приходят из Lockbox, ротация — добавлением нового id. */
export function keyring(): Keyring {
  ring ??= parseKeyring(env().DATA_ENCRYPTION_KEYS);
  return ring;
}
