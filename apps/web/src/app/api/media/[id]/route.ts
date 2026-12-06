import { NextResponse } from "next/server";
import { prisma } from "@gvidon/db";
import { canView } from "@/server/media";
import { currentSession } from "@/server/session";
import { getObjectStream } from "@/server/storage";
import { requireStaff } from "@/server/staff";

export const runtime = "nodejs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Выдача файла после проверки прав. Чужое — 404 (не раскрываем, что файл существует). */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const notFound = () => new NextResponse("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  if (!UUID.test(id)) return notFound();

  const media = await prisma.mediaFile.findUnique({ where: { id } });
  if (!media || media.status !== "ready") return notFound();

  const session = await currentSession();
  const staff = session ? (await requireStaff(req.headers)) !== null : false;
  if (!(await canView(media, { userId: session?.userId ?? null, staff }))) return notFound();

  const body = await getObjectStream(media.storageKey);
  if (!body) return notFound();
  const isPublic = media.kind === "bath_photo";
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
