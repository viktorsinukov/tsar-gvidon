import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@gvidon/db";
import { isValidVin, normalizeVin } from "@gvidon/shared";
import { encryptField } from "@gvidon/shared/server";
import { clientIp, hashIp } from "@/server/crypto";
import { requireDriver } from "@/server/drivers";
import { noStore, parseJson } from "@/server/http";
import { keyring } from "@/server/keyring";
import { audit } from "@/server/staff";

export const runtime = "nodejs";

const year = new Date().getFullYear();
const Body = z
  .object({
    kind: z.enum(["car", "trailer"]),
    brand: z.string().trim().min(2).max(40),
    model: z.string().trim().min(1).max(40),
    year: z.number().int().min(1980).max(year + 1),
    plate: z.string().trim().toUpperCase().regex(/^[0-9A-ZАВЕКМНОРСТУХ]{6,9}$/u),
    color: z.string().trim().max(30).default(""),
    vin: z.string().trim().max(25).default(""),
    towbar: z.boolean().default(false),
    socket: z.boolean().default(false),
    maxTrailerKg: z.number().int().min(100).max(10_000).nullable().default(null),
    drive: z.enum(["fwd", "rwd", "awd"]).nullable().default(null),
    osagoUntil: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().default(null),
  })
  .strict();

/** Добавить машину или прицеп. VIN хранится зашифрованным, в интерфейсе — только последние 4 знака. */
export async function POST(req: Request) {
  const d = await requireDriver();
  if (!d) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: noStore });
  const parsed = await parseJson(req, Body);
  if ("response" in parsed) return parsed.response;
  const v = parsed.data;
  if ((await prisma.vehicle.count({ where: { driverId: d.session.userId } })) >= 5) return NextResponse.json({ error: "too_many" }, { status: 409, headers: noStore });
  if (v.vin && !isValidVin(v.vin)) return NextResponse.json({ error: "invalid_vin", fields: ["vin"] }, { status: 422, headers: noStore });
  const id = randomUUID();
  const vin = v.vin ? normalizeVin(v.vin) : null;
  await prisma.vehicle.create({
    data: {
      id,
      driverId: d.session.userId,
      kind: v.kind,
      brand: v.brand,
      model: v.model,
      year: v.year,
      plate: v.plate,
      color: v.color || null,
      vinEnc: vin ? new Uint8Array(encryptField(keyring(), vin, `vin:${id}`)) : null,
      vinLast4: vin ? vin.slice(-4) : null,
      towbar: v.kind === "car" && v.towbar,
      socket: v.socket,
      maxTrailerKg: v.kind === "car" ? v.maxTrailerKg : null,
      drive: v.kind === "car" ? v.drive : null,
      osagoUntil: v.osagoUntil ? new Date(`${v.osagoUntil}T20:59:59Z`) : null,
    },
  });
  await audit(d.session.userId, "driver.vehicle.add", hashIp(clientIp(req.headers)), { kind: v.kind }, { type: "vehicle", id });
  return NextResponse.json({ ok: true, id }, { status: 201, headers: noStore });
}
