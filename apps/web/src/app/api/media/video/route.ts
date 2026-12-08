import { NextResponse } from "next/server";
import { clientIp, hashIp } from "@/server/crypto";
import { noStore } from "@/server/http";
import { uploadVideo, VIDEO_MAX_BYTES } from "@/server/media";
import { requireOwner } from "@/server/owner";
import { audit } from "@/server/staff";

const STATUS = { too_large: 413, unsupported_type: 415, broken_image: 422, rate_limited: 429, forbidden: 403 } as const;

/** Видеоинструкция к бане: multipart/form-data с полями file и bathId. Тип проверяется по содержимому файла. */
export async function POST(req: Request) {
  const owner = await requireOwner();
  if (!owner) return NextResponse.json({ error: "forbidden" }, { status: 403, headers: noStore });
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > VIDEO_MAX_BYTES + 1024 * 1024) return NextResponse.json({ error: "too_large" }, { status: 413, headers: noStore });
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  const bathId = String(form?.get("bathId") ?? "");
  if (!(file instanceof File) || !/^[0-9a-f-]{36}$/i.test(bathId)) return NextResponse.json({ error: "validation_failed" }, { status: 422, headers: noStore });
  const r = await uploadVideo(owner.session.userId, bathId, Buffer.from(await file.arrayBuffer()));
  if (typeof r === "string") return NextResponse.json({ error: r }, { status: STATUS[r], headers: noStore });
  await audit(owner.session.userId, "media.upload", hashIp(clientIp(req.headers)), { kind: "bath_video" }, { type: "media", id: r.id });
  return NextResponse.json(r, { status: 201, headers: noStore });
}
