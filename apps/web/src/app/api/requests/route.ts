import { NextResponse } from "next/server";
import { z } from "zod";
import { normalizeRuPhone } from "@gvidon/shared";
import { CONSENT_VERSION } from "@/server/auth";
import { clientIp, hashIp } from "@/server/crypto";
import { noStore, parseJson } from "@/server/http";
import { createServiceRequest } from "@/server/serviceRequests";

const Body = z
  .object({
    kind: z.enum(["certificate", "corporate"]),
    name: z.string().trim().min(2).max(80),
    phone: z.string().min(5).max(32),
    city: z.string().trim().max(80).optional(),
    eventDate: z.string().trim().max(40).optional(),
    guests: z.number().int().min(1).max(500).optional(),
    comment: z.string().trim().max(1000).optional(),
    consent: z.literal(true),
  })
  .strict();

/** Заявка на сертификат или корпоратив. Без входа: с согласием на обработку персональных данных. */
export async function POST(req: Request) {
  const parsed = await parseJson(req, Body);
  if ("response" in parsed) return parsed.response;
  const phone = normalizeRuPhone(parsed.data.phone);
  if (!phone) return NextResponse.json({ error: "validation_failed", fields: ["phone"] }, { status: 422, headers: noStore });
  const { kind, name, city, eventDate, guests, comment } = parsed.data;
  const r = await createServiceRequest({ kind, name, city, eventDate, guests, comment, phone, ipHash: hashIp(clientIp(req.headers)), consentVersion: CONSENT_VERSION });
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 429, headers: noStore });
  return NextResponse.json({ ok: true }, { status: 201, headers: noStore });
}
