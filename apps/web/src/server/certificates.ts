import "server-only";
import type { Prisma } from "@gvidon/db";

/** Подарочные сертификаты — списание при оплате корзины. Полная логика — в разделе сертификатов. */
export async function spendCertificate(_tx: Prisma.TransactionClient, _clientId: string, _certId: string | null, _amount: number, _groupId: string): Promise<void> {
  throw new Error("cert_unavailable");
}
