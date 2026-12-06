import "server-only";
import { NextResponse } from "next/server";
import type { TripError } from "./drivers";
import { noStore } from "./http";

const STATUS: Record<TripError, number> = { not_found: 404, not_verified: 403, no_vehicle: 403, taken: 409, own_order: 403, wrong_status: 409 };

export function tripResponse(r: true | TripError) {
  if (r === true) return NextResponse.json({ ok: true }, { headers: noStore });
  return NextResponse.json({ error: r }, { status: STATUS[r], headers: noStore });
}
