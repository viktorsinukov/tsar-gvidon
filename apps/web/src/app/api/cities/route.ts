import { NextResponse } from "next/server";
import { suggestCities } from "@gvidon/shared";

/** Подсказки адреса по справочнику городов (до подключения геокодера Яндекс Карт). */
export function GET(req: Request) {
  const q = (new URL(req.url).searchParams.get("q") ?? "").slice(0, 60);
  return NextResponse.json({ items: suggestCities(q) }, { headers: { "Cache-Control": "public, max-age=3600" } });
}
