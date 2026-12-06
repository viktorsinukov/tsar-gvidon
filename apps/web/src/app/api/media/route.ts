import { NextResponse } from "next/server";
import { z } from "zod";
import { MEDIA_LIMITS } from "@gvidon/shared";
import { clientIp, hashIp } from "@/server/crypto";
import { noStore } from "@/server/http";
import { uploadImage, type UploadError } from "@/server/media";
import { currentSession } from "@/server/session";
import { audit } from "@/server/staff";

export const runtime = "nodejs";

const Fields = z.object({
  kind: z.enum(["avatar", "bath_photo", "document", "act_photo"]),
  bathId: z.string().uuid().nullable(),
  actId: z.string().uuid().nullable(),
  vehicleId: z.string().uuid().nullable(),
  docType: z.string().regex(/^[a-z_]{3,20}$/).nullable(),
});

const STATUS: Record<UploadError, number> = {
  too_large: 413,
  unsupported_type: 415,
  broken_image: 422,
  rate_limited: 429,
  forbidden: 403,
};

/** Загрузка изображения: multipart/form-data с полями file, kind, bathId (необязательно). */
export async function POST(req: Request) {
  const session = await currentSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: noStore });

  // Отсекаем слишком большие запросы до чтения тела.
  const declared = Number(req.headers.get("content-length") ?? "0");
  if (!declared || declared > MEDIA_LIMITS.imageMaxBytes + 64 * 1024) {
    return NextResponse.json({ error: declared ? "too_large" : "length_required" }, { status: declared ? 413 : 411, headers: noStore });
  }
  if (!(req.headers.get("content-type") ?? "").startsWith("multipart/form-data")) {
    return NextResponse.json({ error: "unsupported_media_type" }, { status: 415, headers: noStore });
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: "invalid_form" }, { status: 400, headers: noStore });
  }
  const fields = Fields.safeParse({ kind: form.get("kind"), bathId: form.get("bathId") || null, actId: form.get("actId") || null, vehicleId: form.get("vehicleId") || null, docType: form.get("docType") || null });
  const file = form.get("file");
  if (!fields.success || !(file instanceof File)) {
    return NextResponse.json({ error: "validation_failed" }, { status: 422, headers: noStore });
  }
  if (file.size > MEDIA_LIMITS.imageMaxBytes) return NextResponse.json({ error: "too_large" }, { status: 413, headers: noStore });

  const result = await uploadImage(session.userId, fields.data.kind, fields.data.bathId, Buffer.from(await file.arrayBuffer()), fields.data.actId, { vehicleId: fields.data.vehicleId, docType: fields.data.docType });
  if (typeof result === "string") {
    return NextResponse.json({ error: result }, { status: STATUS[result], headers: noStore });
  }
  await audit(session.userId, "media.upload", hashIp(clientIp(req.headers)), { kind: fields.data.kind, docType: fields.data.docType }, { type: "media", id: result.id });
  return NextResponse.json({ ok: true, ...result, url: `/api/media/${result.id}` }, { status: 201, headers: noStore });
}
