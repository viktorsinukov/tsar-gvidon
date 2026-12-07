import { NextResponse } from "next/server";
import { z } from "zod";
import { requestCode } from "@/server/auth";
import { clientIp, hashIp } from "@/server/crypto";
import { noStore, parseJson } from "@/server/http";

const Body = z.object({ phone: z.string().min(5).max(32) }).strict();

/** Отправить SMS-код для входа. Ответ не раскрывает, зарегистрирован ли номер; пауза 60 с, лимиты на номер и IP. */
export async function POST(req: Request) {
  const parsed = await parseJson(req, Body);
  if ("response" in parsed) return parsed.response;
  const result = await requestCode(parsed.data.phone, hashIp(clientIp(req.headers)));
  if (!result.ok) {
    const status = result.error === "rate_limited" ? 429 : 422;
    const headers: Record<string, string> = { ...noStore };
    if (result.retryAfterSeconds) headers["Retry-After"] = String(result.retryAfterSeconds);
    return NextResponse.json(result, { status, headers });
  }
  return NextResponse.json(result, { headers: noStore });
}
