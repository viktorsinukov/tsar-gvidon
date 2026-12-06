import "server-only";
import { NextResponse } from "next/server";
import type { BreachError } from "./breach";
import { noStore } from "./http";

const STATUS: Record<BreachError, number> = { not_found: 404, wrong_status: 409, too_early: 409, too_late: 409, act_started: 409 };

export function breachResponse(r: true | BreachError | Record<string, unknown>) {
  if (typeof r === "string") return NextResponse.json({ error: r }, { status: STATUS[r], headers: noStore });
  return NextResponse.json({ ok: true, ...(typeof r === "object" ? r : {}) }, { headers: noStore });
}
