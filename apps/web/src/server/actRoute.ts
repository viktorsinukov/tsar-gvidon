import "server-only";
import { NextResponse } from "next/server";
import type { ActError } from "./acts";
import { noStore } from "./http";

const STATUS: Record<ActError, number> = {
  not_found: 404,
  forbidden: 403,
  wrong_status: 409,
  need_photos: 422,
  cooldown: 429,
  invalid_code: 401,
  expired: 410,
  too_many_attempts: 429,
};

export function actResponse(r: true | ActError | { id: string }) {
  if (typeof r === "string") return NextResponse.json({ error: r }, { status: STATUS[r], headers: noStore });
  return NextResponse.json({ ok: true, ...(typeof r === "object" ? r : {}) }, { headers: noStore });
}

export const unauthorized = () => NextResponse.json({ error: "unauthorized" }, { status: 401, headers: noStore });
