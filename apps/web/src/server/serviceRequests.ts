import "server-only";
import { randomUUID } from "node:crypto";
import { prisma, type ServiceRequestKind, type ServiceRequestStatus } from "@gvidon/db";
import { decryptFieldText, encryptField } from "@gvidon/shared/server";
import { keyring } from "./keyring";

/**
 * Заявки на подарочные сертификаты и корпоративы (публичные страницы /sertifikaty и /korporativy).
 * Телефон шифруется; поддержка открывает номер по кнопке, каждое открытие пишется в журнал.
 */
export const REQUEST_KIND_TEXT: Record<ServiceRequestKind, string> = { certificate: "Сертификат", corporate: "Корпоратив" };
export const REQUEST_STATUS_TEXT: Record<ServiceRequestStatus, string> = { new: "новая", in_work: "в работе", done: "выполнена", rejected: "отказ" };

/** Не больше 5 заявок с одного IP за час — защита от спама. */
export const REQUESTS_PER_IP_PER_HOUR = 5;

export async function createServiceRequest(input: {
  kind: ServiceRequestKind;
  name: string;
  phone: string;
  city?: string;
  eventDate?: string;
  guests?: number;
  comment?: string;
  ipHash: string;
  consentVersion: string;
}): Promise<{ ok: true; id: string } | { ok: false; error: "too_many" }> {
  const recent = await prisma.serviceRequest.count({ where: { ipHash: input.ipHash, createdAt: { gt: new Date(Date.now() - 3_600_000) } } });
  if (recent >= REQUESTS_PER_IP_PER_HOUR) return { ok: false, error: "too_many" };
  const id = randomUUID();
  await prisma.serviceRequest.create({
    data: {
      id,
      kind: input.kind,
      name: input.name,
      phoneEnc: new Uint8Array(encryptField(keyring(), input.phone, `service_request:${id}`)),
      phoneLast4: input.phone.slice(-4),
      city: input.city || null,
      eventDate: input.eventDate || null,
      guests: input.guests ?? null,
      comment: input.comment || null,
      ipHash: input.ipHash,
      consentVersion: input.consentVersion,
    },
  });
  return { ok: true, id };
}

export function revealRequestPhone(r: { id: string; phoneEnc: Uint8Array }): string {
  return decryptFieldText(keyring(), r.phoneEnc, `service_request:${r.id}`);
}
