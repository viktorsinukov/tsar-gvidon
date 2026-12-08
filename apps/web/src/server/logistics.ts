import "server-only";
import { randomUUID } from "node:crypto";
import { prisma } from "@gvidon/db";
import { brandItem, maskPhone, normalizeRuPhone, sanitizeKit } from "@gvidon/shared";
import { encryptField } from "@gvidon/shared/server";
import { keyring } from "./keyring";
import { setLegMode } from "./drivers";

/* ───────── Свои водители (прототип 5.4) ───────── */

export async function ownDrivers(ownerId: string) {
  return prisma.ownerDriver.findMany({ where: { ownerId }, orderBy: { createdAt: "asc" }, select: { id: true, name: true, phoneMasked: true, onDuty: true } });
}

export async function addOwnDriver(ownerId: string, name: string, phoneRaw: string): Promise<{ id: string } | { error: "bad_phone" | "too_many" }> {
  const phone = normalizeRuPhone(phoneRaw);
  if (!phone) return { error: "bad_phone" };
  if ((await prisma.ownerDriver.count({ where: { ownerId } })) >= 20) return { error: "too_many" };
  const id = randomUUID();
  await prisma.ownerDriver.create({ data: { id, ownerId, name, phoneEnc: new Uint8Array(encryptField(keyring(), phone, `own_driver:${id}`)), phoneMasked: maskPhone(phone) } });
  return { id };
}

export async function setOwnDriver(ownerId: string, id: string, patch: { onDuty?: boolean; remove?: boolean }) {
  const d = await prisma.ownerDriver.findFirst({ where: { id, ownerId } });
  if (!d) return false;
  if (patch.remove) {
    await prisma.ownerDriver.delete({ where: { id } });
    await prisma.orderPacking.updateMany({ where: { deliveryBy: id }, data: { deliveryBy: "self" } });
    await prisma.orderPacking.updateMany({ where: { pickupBy: id }, data: { pickupBy: "self" } });
  } else if (patch.onDuty !== undefined) await prisma.ownerDriver.update({ where: { id }, data: { onDuty: patch.onDuty } });
  return true;
}

/* ───────── Лист сборки (прототип 5.3) ───────── */

export interface PackItem {
  key: string;
  name: string;
  note: string;
  qty: string;
}
export interface PackGroup {
  key: string;
  title: string;
  note: string;
  hot: boolean;
  items: PackItem[];
}

const SAFE: [string, string, string][] = [
  ["Огнетушитель", "проверить пломбу", "1 шт"],
  ["Аптечка", "", "1 шт"],
  ["Бак и печь чистые", "зола выгребена", "✓"],
  ["Фото бани перед выездом", "для акта приёмки", "6 фото"],
];

const TUB_TYPES = new Set(["hot_tub", "plunge_pool"]);

/** Что положить в машину по заказу: комплект бани, допы клиента, фирменное, второй предмет того же рейса, банщик, проверка перед выездом. */
export async function packingList(orderId: string, ownerId: string): Promise<PackGroup[]> {
  const o = await prisma.order.findFirst({
    where: { id: orderId, bath: { ownerId } },
    select: { id: true, groupId: true, status: true, bath: { select: { type: true, kit: true } }, lines: { select: { kind: true, title: true, quantity: true, meta: true } } },
  });
  if (!o) return [];
  const groups: PackGroup[] = [];
  const kit = sanitizeKit(o.bath.kit);
  const kitTitle = TUB_TYPES.has(o.bath.type) ? "КОМПЛЕКТ ЧАНА" : "КОМПЛЕКТ БАНИ";
  if (kit.length) groups.push({ key: "k", title: kitTitle, note: "", hot: false, items: kit.map((k, i) => ({ key: `k${i}`, name: k.label, note: k.note, qty: k.qty || "1 шт" })) });
  const extras = o.lines.filter((l) => l.kind === "extra" && !l.title.startsWith("Подарок за отзыв"));
  if (extras.length)
    groups.push({
      key: "d",
      title: o.status === "cancelled" ? "ДОПЫ КЛИЕНТА" : "ДОПЫ КЛИЕНТА — НЕ ЗАБЫТЬ",
      note: o.status === "cancelled" ? "Заказ отменён — собирать не нужно" : "Клиент оплатил отдельно",
      hot: o.status !== "cancelled",
      items: extras.map((l, i) => ({ key: `d${i}`, name: l.title, note: "", qty: `${l.quantity} шт` })),
    });
  const brand = o.lines.filter((l) => l.kind === "branded_extra");
  if (brand.length) {
    const stock = await prisma.ownerBrandStock.findMany({ where: { ownerId }, select: { itemCode: true, tags: true } });
    groups.push({
      key: "b",
      title: "★ ФИРМЕННОЕ",
      note: "Проверить целостность, сфотографировать",
      hot: true,
      items: brand.map((l, i) => {
        const code = (l.meta as { code?: string }).code ?? "";
        const tags = stock.find((s) => s.itemCode === code)?.tags ?? [];
        return { key: `b${i}`, name: brandItem(code)?.title ?? l.title.replace(/^★ /, ""), note: tags.length ? `бирка ${tags.slice(0, l.quantity).join(", ")}` : "", qty: `${l.quantity} шт` };
      }),
    });
  }
  // Второй предмет того же рейса: чан или купель из той же корзины
  if (o.groupId) {
    const mates = await prisma.order.findMany({ where: { groupId: o.groupId, id: { not: o.id }, status: { notIn: ["cancelled"] } }, orderBy: { createdAt: "asc" }, select: { id: true, number: true, createdAt: true, bath: { select: { title: true, type: true, kit: true } } } });
    const self = await prisma.order.findUnique({ where: { id: o.id }, select: { createdAt: true } });
    const isMain = mates.every((m) => m.createdAt >= (self?.createdAt ?? new Date(0)));
    if (isMain)
      mates.forEach((m, n) =>
        groups.push({
          key: `c${n}`,
          title: `${TUB_TYPES.has(m.bath.type) ? "ЧАН" : "БАНЯ"} (ОТДЕЛЬНАЯ ПОЗИЦИЯ)`,
          note: `«${m.bath.title}», заказ №${m.number} — едет тем же рейсом, второй прицеп`,
          hot: true,
          items: [{ key: `c${n}x`, name: m.bath.title, note: "бирка, крышка", qty: "1 шт" }, ...sanitizeKit(m.bath.kit).map((k, i) => ({ key: `c${n}${i}`, name: k.label, note: k.note, qty: k.qty || "1 шт" }))],
        }),
      );
  }
  const bather = o.lines.find((l) => l.kind === "bather");
  if (bather) groups.push({ key: "p", title: "БАНЩИК", note: `${bather.title.replace(/^Банщик: /, "Заявка в работе: ").replace(/ — заявка$/, "")}. Мастер приедет сам — от вас ничего не нужно.`, hot: false, items: [] });
  if (o.status !== "cancelled") groups.push({ key: "s", title: "ПЕРЕД ВЫЕЗДОМ", note: "", hot: false, items: SAFE.map(([name, note, qty], i) => ({ key: `s${i}`, name, note, qty })) });
  return groups;
}

export async function packingOf(orderIds: string[]) {
  const rows = await prisma.orderPacking.findMany({ where: { orderId: { in: orderIds } } });
  return new Map(rows.map((r) => [r.orderId, r]));
}

export type PackingError = "not_found" | "bad_driver" | "trip" | "wrong_status";

/** Отметки сборки и «кто везёт» по плечам: сам, свой водитель или водитель портала. */
export async function updatePacking(orderId: string, ownerId: string, patch: { toggle?: string; all?: boolean; ready?: boolean; deliveryBy?: string; pickupBy?: string }): Promise<true | PackingError> {
  const o = await prisma.order.findFirst({ where: { id: orderId, bath: { ownerId } }, select: { id: true, status: true, selfPickup: true } });
  if (!o) return "not_found";
  // Отметки приходят очередью быстрых запросов («галочка», «отметить всё», «готово»): каждый читает и пишет
  // строку под блокировкой, иначе поздний запрос затирает ранний устаревшими отметками.
  await prisma.orderPacking.createMany({ data: [{ orderId }], skipDuplicates: true });
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT 1 FROM order_packing WHERE order_id = ${orderId}::uuid FOR UPDATE`;
    const cur = await tx.orderPacking.findUniqueOrThrow({ where: { orderId } });
    let checked = cur.checked;
    if (patch.toggle) {
      if (!/^[a-z]\d{0,2}x?\d{0,2}$/.test(patch.toggle)) return "not_found" as const;
      checked = checked.includes(patch.toggle) ? checked.filter((k) => k !== patch.toggle) : [...checked, patch.toggle];
    }
    if (patch.all) checked = (await packingList(orderId, ownerId)).flatMap((g) => g.items.map((i) => i.key));
    const data: { checked?: string[]; ready?: boolean; deliveryBy?: string; pickupBy?: string } = {};
    if (patch.toggle || patch.all) data.checked = checked;
    if (patch.ready !== undefined) data.ready = patch.ready;
    for (const [leg, field] of [["delivery", "deliveryBy"], ["pickup", "pickupBy"]] as const) {
      const v = patch[field];
      if (v === undefined || v === cur[field]) continue;
      if (o.selfPickup) return "wrong_status" as const;
      if (v !== "self" && v !== "portal") {
        const d = await tx.ownerDriver.findFirst({ where: { id: v, ownerId } });
        if (!d) return "bad_driver" as const;
      }
      // Поиск водителя на портале — через рейсы (лента водителей); снять поиск можно, пока его никто не взял.
      if (v === "portal" || cur[field] === "portal") {
        const r = await setLegMode(orderId, ownerId, leg, v === "portal" ? "portal" : "self");
        if (r !== true) return "trip" as const;
      }
      data[field] = v;
    }
    if (Object.keys(data).length) await tx.orderPacking.update({ where: { orderId }, data });
    return true as const;
  });
}
