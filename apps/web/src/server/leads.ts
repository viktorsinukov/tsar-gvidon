import "server-only";
import { createHmac, randomUUID } from "node:crypto";
import { prisma, type LeadStatus } from "@gvidon/db";
import type { LeadRow } from "@gvidon/shared";
import { decryptFieldText, encryptField } from "@gvidon/shared/server";
import { env } from "./env";
import { keyring } from "./keyring";

/**
 * База потенциальных владельцев (ТЗ 13): персональные приглашения, статусы, заметки.
 * Телефон хранится зашифрованным, совпадения ищутся по HMAC; полный номер открывается по кнопке с записью в журнал.
 */
export function leadKey(phone: string): string {
  return createHmac("sha256", env().SESSION_SECRET).update(`lead:${phone}`).digest("hex");
}

export async function importLeads(rows: readonly LeadRow[]): Promise<{ created: number; skipped: number }> {
  const hashes = rows.map((r) => leadKey(r.phone));
  const existing = new Set((await prisma.ownerLead.findMany({ where: { phoneHash: { in: hashes } }, select: { phoneHash: true } })).map((l) => l.phoneHash));
  const users = new Map((await prisma.user.findMany({ where: { phone: { in: rows.map((r) => r.phone) } }, select: { id: true, phone: true } })).map((u) => [u.phone, u.id]));
  const ring = keyring();
  const data = rows
    .filter((r) => !existing.has(leadKey(r.phone)))
    .map((r) => {
      const id = randomUUID();
      const userId = users.get(r.phone) ?? null;
      return { id, phoneHash: leadKey(r.phone), phoneEnc: new Uint8Array(encryptField(ring, r.phone, `lead:${id}`)), phoneLast4: r.phone.slice(-4), name: r.name, city: r.city, source: r.source, link: r.link, userId, status: (userId ? "registered" : "new") as LeadStatus };
    });
  for (let i = 0; i < data.length; i += 500) await prisma.ownerLead.createMany({ data: data.slice(i, i + 500), skipDuplicates: true });
  return { created: data.length, skipped: rows.length - data.length };
}

/** При регистрации пользователя — отметить лид «зарегистрировался». */
export async function linkLeadOnRegister(userId: string, phone: string): Promise<void> {
  await prisma.ownerLead.updateMany({ where: { phoneHash: leadKey(phone), status: { in: ["new", "invited"] } }, data: { userId, status: "registered" } });
  await prisma.ownerLead.updateMany({ where: { phoneHash: leadKey(phone), userId: null }, data: { userId } });
}

export function revealLeadPhone(lead: { id: string; phoneEnc: Uint8Array }): string {
  return decryptFieldText(keyring(), lead.phoneEnc, `lead:${lead.id}`);
}

export const LEAD_STATUS_TEXT: Record<LeadStatus, string> = { new: "новый", invited: "приглашён", registered: "зарегистрировался", declined: "отказался", do_not_contact: "не беспокоить" };

export async function leadStats() {
  const [groups, connected] = await Promise.all([
    prisma.ownerLead.groupBy({ by: ["status"], _count: true }),
    prisma.$queryRaw<{ n: bigint }[]>`SELECT count(DISTINCT l.id) AS n FROM owner_leads l JOIN baths b ON b.owner_id = l.user_id AND b.status = 'published'`,
  ]);
  const by = Object.fromEntries(groups.map((g) => [g.status, g._count])) as Partial<Record<LeadStatus, number>>;
  return { total: groups.reduce((a, g) => a + g._count, 0), by, connected: Number(connected[0]?.n ?? 0) };
}
