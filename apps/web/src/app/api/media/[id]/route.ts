import { NextResponse } from "next/server";
import sharp from "sharp";
import { prisma } from "@gvidon/db";
import { canView } from "@/server/media";
import { currentSession } from "@/server/session";
import { getObjectStream } from "@/server/storage";
import { audit, requireStaff } from "@/server/staff";
import { clientIp, hashIp } from "@/server/crypto";
import { MIN_PHOTOS } from "@gvidon/shared";

export const runtime = "nodejs";

const WIDTHS = new Set([320, 640, 1280]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Выдача файла после проверки прав. Чужое — 404 (не раскрываем, что файл существует). */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const notFound = () => new NextResponse("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  if (!UUID.test(id)) return notFound();

  const media = await prisma.mediaFile.findUnique({ where: { id } });
  if (!media || media.status !== "ready") return notFound();

  const session = await currentSession();
  const staff = session ? await requireStaff(req.headers) : null;
  const access = await canView(media, { userId: session?.userId ?? null, staffPerms: staff?.perms ?? null });
  if (!access) return notFound();
  // Просмотр чужого файла сотрудником — в журнал (политика ПД обещает фиксацию доступа сотрудников)
  if (access === "staff" && staff && (media.kind === "document" || media.kind === "act_photo")) await audit(staff.session.userId, "media.staff_view", hashIp(clientIp(req.headers)), { kind: media.kind }, { type: "media", id });

  const body = await getObjectStream(media.storageKey);
  if (!body) return notFound();
  // Кэшировать в общих кэшах можно только фото опубликованной бани (черновик видит лишь владелец).
  const isPublic = media.kind === "bath_photo" && !!media.bathId && (await prisma.bath.findUnique({ where: { id: media.bathId }, select: { status: true } }))?.status === "published";
  // Уменьшенная копия для списков и телефонов: ?w=320|640|1280 (оригинал — до 2560 px).
  const w = Number(new URL(req.url).searchParams.get("w"));
  if (WIDTHS.has(w) && media.mime.startsWith("image/")) {
    const original = Buffer.from(await new Response(body).arrayBuffer());
    const small = await sharp(original, { limitInputPixels: 50_000_000 }).resize({ width: w, withoutEnlargement: true }).webp({ quality: 72 }).toBuffer();
    return new NextResponse(new Uint8Array(small), {
      headers: {
        "Content-Type": "image/webp",
        "Content-Length": String(small.length),
        "Content-Disposition": "inline",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
        "Cache-Control": isPublic ? "public, max-age=86400, immutable" : "private, no-store",
        ETag: `"${media.sha256}-w${w}"`,
      },
    });
  }
  return new NextResponse(body, {
    headers: {
      "Content-Type": media.mime,
      "Content-Length": String(media.bytes),
      "Content-Disposition": "inline",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Cache-Control": isPublic ? "public, max-age=86400, immutable" : "private, no-store",
      ETag: `"${media.sha256}"`,
    },
  });
}

/** Удалить свой файл (например, фото из карточки бани). Файл помечается удалённым. */
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await currentSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: { "Cache-Control": "no-store" } });
  if (!UUID.test(id)) return new NextResponse("Not found", { status: 404 });
  const media = await prisma.mediaFile.findFirst({ where: { id, ownerUserId: session.userId, status: "ready" } });
  if (!media) return new NextResponse("Not found", { status: 404 });
  // Фото акта — доказательство: после отправки на подпись его не удалить никому.
  if (media.kind === "act_photo" && media.actId) {
    const act = await prisma.act.findUnique({ where: { id: media.actId }, select: { status: true, codeHash: true } });
    if (!act || act.status !== "draft" || act.codeHash) return NextResponse.json({ error: "act_locked" }, { status: 409, headers: { "Cache-Control": "no-store" } });
  }
  if (media.kind === "bath_photo" && media.bathId) {
    const bath = await prisma.bath.findUnique({ where: { id: media.bathId }, select: { status: true } });
    const left = await prisma.mediaFile.count({ where: { bathId: media.bathId, kind: "bath_photo", status: "ready" } });
    // У опубликованной бани нельзя оставить меньше минимума фото.
    if (bath?.status === "published" && left <= MIN_PHOTOS) {
      return NextResponse.json({ error: "min_photos" }, { status: 409, headers: { "Cache-Control": "no-store" } });
    }
  }
  await prisma.mediaFile.update({ where: { id }, data: { status: "deleted" } });
  await audit(session.userId, "media.delete", hashIp(clientIp(req.headers)), {}, { type: "media", id });
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
