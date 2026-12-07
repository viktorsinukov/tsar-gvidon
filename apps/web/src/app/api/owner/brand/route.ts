import { NextResponse } from "next/server";
import { z } from "zod";
import { noStore, parseJson } from "@/server/http";
import { requireOwner } from "@/server/owner";
import { buyBrand, setBrand } from "@/server/brand";

const Buy = z
  .object({
    code: z.string().regex(/^[a-z]{2,12}$/),
    more: z.boolean().default(false),
    method: z.enum(["card", "sbp", "invoice"]).default("card"),
    /** Оплата только в тестовом режиме: без реальных списаний, полей карты нет. */
    consent: z.literal(true),
  })
  .strict();

/** «Купить · цена» и «+ докупить» на странице «★ Фирменные допы». */
export async function POST(req: Request) {
  const owner = await requireOwner();
  if (!owner) return NextResponse.json({ error: "forbidden" }, { status: 403, headers: noStore });
  const parsed = await parseJson(req, Buy);
  if ("response" in parsed) return parsed.response;
  const r = await buyBrand(owner.session.userId, parsed.data.code, parsed.data.method, parsed.data.more);
  if ("error" in r) return NextResponse.json(r, { status: r.error === "no_tariff" ? 403 : 409, headers: noStore });
  return NextResponse.json(r, { status: 201, headers: noStore });
}

const Patch = z
  .object({
    code: z.string().regex(/^[a-z]{2,12}$/),
    status: z.enum(["placed", "hidden"]).optional(),
    rent: z.number().int().min(0).max(100_000).optional(),
  })
  .strict();

/** «Разместить для клиента», «Скрыть от клиентов», цена аренды. */
export async function PATCH(req: Request) {
  const owner = await requireOwner();
  if (!owner) return NextResponse.json({ error: "forbidden" }, { status: 403, headers: noStore });
  const parsed = await parseJson(req, Patch);
  if ("response" in parsed) return parsed.response;
  const { code, status, rent } = parsed.data;
  const r = await setBrand(owner.session.userId, code, { status, rent: rent === undefined ? undefined : rent * 100 });
  if ("error" in r) return NextResponse.json(r, { status: r.error === "no_tariff" ? 403 : 409, headers: noStore });
  return NextResponse.json(r, { headers: noStore });
}
