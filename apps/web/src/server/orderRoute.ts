import "server-only";
import { NextResponse } from "next/server";
import type { ActionError } from "./orders";
import { noStore } from "./http";

const STATUS: Record<ActionError, number> = { not_found: 404, wrong_status: 409, too_late: 409 };

export function actionResponse(r: unknown) {
  if (typeof r === "string") return NextResponse.json({ error: r }, { status: STATUS[r as ActionError] ?? 400, headers: noStore });
  return NextResponse.json({ ok: true, ...(typeof r === "object" && r ? r : {}) }, { headers: noStore });
}
