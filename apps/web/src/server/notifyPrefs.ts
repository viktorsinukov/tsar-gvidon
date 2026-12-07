import "server-only";
import { prisma } from "@gvidon/db";
import { notifyEnabled, type NotifyChannel, type NotifyEvent } from "@gvidon/shared";

/** Хочет ли пользователь получать это уведомление по этому каналу (по умолчанию — да). */
export async function wants(userId: string, event: NotifyEvent, channel: NotifyChannel): Promise<boolean> {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { notifyOff: true } });
  return notifyEnabled(u?.notifyOff ?? [], event, channel);
}
