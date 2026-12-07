import "server-only";
import { prisma, type Prisma } from "@gvidon/db";
import { BRAND_ITEMS, brandActions, brandFree, brandItem, type BrandItem, type BrandStatus } from "@gvidon/shared";

/** Заказы, которые держат инвентарь: от заявки до возврата. */
const HOLDING = ["awaiting_confirmation", "confirmed", "in_transit", "at_client", "pickup"] as const;

export interface BrandBusy {
  from: Date;
  to: Date;
  qty: number;
  orderNumber: number;
  bathTitle: string;
}

/** Где сейчас фирменные вещи владельца: строки заказов вида branded_extra с кодом позиции. */
export async function brandBusy(ownerId: string, tx: Prisma.TransactionClient = prisma): Promise<Map<string, BrandBusy[]>> {
  const lines = await tx.orderLine.findMany({
    where: { kind: "branded_extra", order: { bath: { ownerId }, status: { in: [...HOLDING] } } },
    select: { quantity: true, meta: true, order: { select: { number: true, deliveryAt: true, pickupAt: true, bath: { select: { title: true } } } } },
  });
  const out = new Map<string, BrandBusy[]>();
  for (const l of lines) {
    const code = (l.meta as { code?: string }).code;
    if (!code) continue;
    const list = out.get(code) ?? [];
    list.push({ from: l.order.deliveryAt, to: l.order.pickupAt, qty: l.quantity, orderNumber: l.order.number, bathTitle: l.order.bath.title });
    out.set(code, list);
  }
  return out;
}

export interface OwnerBrandRow {
  item: BrandItem;
  stock: { id: string; qty: number; rent: number; status: BrandStatus; arrivesOn: Date | null } | null;
  busy: BrandBusy[];
  actions: ReturnType<typeof brandActions>;
}

export async function ownerBrand(ownerId: string) {
  const [partner, stock, busy, baths] = await Promise.all([
    prisma.partnerProfile.findUnique({ where: { userId: ownerId }, select: { tariff: true } }),
    prisma.ownerBrandStock.findMany({ where: { ownerId } }),
    brandBusy(ownerId),
    prisma.bath.count({ where: { ownerId } }),
  ]);
  const brandTariff = partner?.tariff === "brand";
  const rows: OwnerBrandRow[] = BRAND_ITEMS.map((item) => {
    const s = stock.find((x) => x.itemCode === item.code) ?? null;
    return {
      item,
      stock: s ? { id: s.id, qty: s.qty, rent: s.rent, status: s.status, arrivesOn: s.arrivesOn } : null,
      busy: busy.get(item.code) ?? [],
      actions: brandActions(brandTariff, s?.status ?? null),
    };
  });
  return { brandTariff, rows, owned: stock.length, baths };
}

export type BrandError = "no_tariff" | "bad_item" | "not_owned" | "bad_state" | "owned";

/**
 * Покупка у нас (тестовый режим оплаты — без реального списания): позиция «в обработке»,
 * дату поставки ставит отдел закупок в админке. «+ докупить» — ещё одна штука той же позиции.
 */
export async function buyBrand(ownerId: string, code: string, method: "card" | "sbp" | "invoice", more: boolean): Promise<{ ok: true } | { error: BrandError }> {
  const item = brandItem(code);
  if (!item) return { error: "bad_item" };
  const partner = await prisma.partnerProfile.findUnique({ where: { userId: ownerId }, select: { tariff: true } });
  if (partner?.tariff !== "brand") return { error: "no_tariff" };
  return prisma.$transaction(async (tx) => {
    const cur = await tx.ownerBrandStock.findUnique({ where: { ownerId_itemCode: { ownerId, itemCode: code } } });
    if (more ? !cur : cur) return { error: more ? ("not_owned" as const) : ("owned" as const) };
    if (cur && cur.qty >= 99) return { error: "bad_state" as const };
    await tx.payment.create({ data: { clientId: ownerId, purpose: "brand", method, amount: item.price } });
    if (cur) await tx.ownerBrandStock.update({ where: { id: cur.id }, data: { qty: { increment: 1 } } });
    else await tx.ownerBrandStock.create({ data: { ownerId, itemCode: code, rent: item.rent, status: "processing" } });
    await tx.auditLog.create({ data: { actorId: ownerId, action: more ? "brand.buy_more" : "brand.buy", entityType: "brand_stock", entityId: code } });
    return { ok: true as const };
  });
}

/** «Разместить для клиента» / «Скрыть от клиентов», цена аренды для клиента. */
export async function setBrand(ownerId: string, code: string, patch: { status?: "placed" | "hidden"; rent?: number }): Promise<{ ok: true } | { error: BrandError }> {
  const partner = await prisma.partnerProfile.findUnique({ where: { userId: ownerId }, select: { tariff: true } });
  const cur = await prisma.ownerBrandStock.findUnique({ where: { ownerId_itemCode: { ownerId, itemCode: code } } });
  if (!cur) return { error: "not_owned" };
  const act = brandActions(partner?.tariff === "brand", cur.status);
  if (patch.status === "placed" && !act.place) return { error: partner?.tariff === "brand" ? "bad_state" : "no_tariff" };
  if (patch.status === "hidden" && !act.hide) return { error: partner?.tariff === "brand" ? "bad_state" : "no_tariff" };
  await prisma.ownerBrandStock.update({ where: { id: cur.id }, data: { status: patch.status, rent: patch.rent } });
  return { ok: true };
}

/** Отдел закупок: дата поставки, «доставлено на стоянку», номера бирок. */
export async function adminBrandStatus(actorId: string, id: string, patch: { status: "awaiting" | "arrived"; arrivesOn?: Date; tags?: string[] }) {
  const cur = await prisma.ownerBrandStock.findUnique({ where: { id } });
  if (!cur || (cur.status !== "processing" && cur.status !== "awaiting")) return false;
  if (patch.status === "awaiting" && !patch.arrivesOn) return false;
  await prisma.ownerBrandStock.update({ where: { id }, data: { status: patch.status, arrivesOn: patch.status === "awaiting" ? patch.arrivesOn : cur.arrivesOn, tags: patch.tags ?? cur.tags } });
  await prisma.auditLog.create({ data: { actorId, action: `brand.${patch.status}`, entityType: "brand_stock", entityId: id } });
  return true;
}

export async function brandQueue() {
  return prisma.ownerBrandStock.findMany({
    where: { status: { in: ["processing", "awaiting"] } },
    orderBy: { createdAt: "asc" },
    include: { owner: { select: { name: true } } },
  });
}

export interface PublicBrand {
  code: string;
  tag: string;
  title: string;
  branding: string;
  rent: number;
  qty: number;
  /** Сколько свободно на выбранные даты; null — даты не выбраны. */
  free: number | null;
  /** С какого момента освободится, если сейчас всё занято. */
  freeFrom: Date | null;
}

/** Вкладка «★ Фирменные» в карточке бани: размещённые позиции владельца и свободное количество на даты. */
export async function publicBrand(ownerId: string, dates: { from: Date; to: Date } | null, tx: Prisma.TransactionClient = prisma): Promise<PublicBrand[]> {
  const partner = await tx.partnerProfile.findUnique({ where: { userId: ownerId }, select: { tariff: true } });
  if (partner?.tariff !== "brand") return [];
  const [stock, busy] = await Promise.all([tx.ownerBrandStock.findMany({ where: { ownerId, status: "placed" } }), brandBusy(ownerId, tx)]);
  return stock.flatMap((s) => {
    const item = brandItem(s.itemCode);
    if (!item) return [];
    const b = busy.get(s.itemCode) ?? [];
    const free = dates ? brandFree(s.qty, b, dates.from, dates.to) : null;
    const overlapping = dates ? b.filter((x) => x.from < dates.to && x.to > dates.from) : [];
    const freeFrom = free === 0 && overlapping.length ? new Date(Math.max(...overlapping.map((x) => x.to.getTime()))) : null;
    return [{ code: item.code, tag: item.tag, title: item.title, branding: item.branding, rent: s.rent, qty: s.qty, free, freeFrom }];
  });
}
