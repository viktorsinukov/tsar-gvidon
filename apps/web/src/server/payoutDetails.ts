import "server-only";
import { prisma } from "@gvidon/db";
import { decryptFieldText, encryptField } from "@gvidon/shared/server";
import { keyring } from "./keyring";

export interface PayoutDetails {
  holder: string;
  account: string;
  bik: string;
  bank: string;
}

const ctx = (userId: string) => `payout_details:${userId}`;

/** Реквизиты для выплат владельца или водителя — хранятся зашифрованными, в кабинете показываем маску. */
export async function payoutDetails(userId: string, role: "owner" | "driver" | "bather"): Promise<{ masked: string; inn: string | null } | null> {
  const row =
    role === "owner"
      ? await prisma.partnerProfile.findUnique({ where: { userId }, select: { payoutDetailsEnc: true, inn: true } })
      : role === "driver"
        ? await prisma.driverProfile.findUnique({ where: { userId }, select: { payoutDetailsEnc: true, inn: true } })
        : await prisma.batherProfile.findUnique({ where: { userId }, select: { payoutDetailsEnc: true } }).then((r) => (r ? { ...r, inn: null as string | null } : null));
  if (!row) return null;
  const inn = row.inn ? `${row.inn.slice(0, 5)}•••••` : null;
  if (!row.payoutDetailsEnc || row.payoutDetailsEnc.length === 0) return { masked: "", inn };
  try {
    const d = JSON.parse(decryptFieldText(keyring(), row.payoutDetailsEnc, ctx(userId))) as PayoutDetails;
    return { masked: `${d.holder} · р/с ••••${d.account.slice(-4)}, ${d.bank}`, inn };
  } catch {
    return { masked: "", inn };
  }
}

export async function setPayoutDetails(userId: string, role: "owner" | "driver" | "bather", d: PayoutDetails): Promise<boolean> {
  const enc = new Uint8Array(encryptField(keyring(), JSON.stringify(d), ctx(userId)));
  const r =
    role === "owner"
      ? await prisma.partnerProfile.updateMany({ where: { userId }, data: { payoutDetailsEnc: enc } })
      : role === "driver"
        ? await prisma.driverProfile.updateMany({ where: { userId }, data: { payoutDetailsEnc: enc } })
        : await prisma.batherProfile.updateMany({ where: { userId }, data: { payoutDetailsEnc: enc } });
  return r.count > 0;
}

/** Реквизиты получателя полностью (для платёжного поручения): владелец, водитель или банщик — что найдётся. */
export async function payoutDetailsFull(userId: string): Promise<(PayoutDetails & { inn: string | null }) | null> {
  const [partner, driver, bather] = await Promise.all([
    prisma.partnerProfile.findUnique({ where: { userId }, select: { payoutDetailsEnc: true, inn: true } }),
    prisma.driverProfile.findUnique({ where: { userId }, select: { payoutDetailsEnc: true, inn: true } }),
    prisma.batherProfile.findUnique({ where: { userId }, select: { payoutDetailsEnc: true } }),
  ]);
  const row = [partner, driver, bather ? { ...bather, inn: null as string | null } : null].find((r) => r?.payoutDetailsEnc && r.payoutDetailsEnc.length > 0);
  if (!row?.payoutDetailsEnc) return null;
  try {
    const d = JSON.parse(decryptFieldText(keyring(), row.payoutDetailsEnc, ctx(userId))) as PayoutDetails & { inn?: string };
    return { ...d, inn: row.inn ?? d.inn ?? partner?.inn ?? driver?.inn ?? null };
  } catch {
    return null;
  }
}
