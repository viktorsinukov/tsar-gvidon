import "server-only";
import { NextResponse } from "next/server";
import type { z } from "zod";

const MAX_BODY_BYTES = 16 * 1024;

/** Читает и проверяет JSON-тело по схеме. Ошибки — единым форматом, без деталей внутренностей. */
export async function parseJson<T extends z.ZodType>(req: Request, schema: T): Promise<{ data: z.infer<T> } | { response: NextResponse }> {
  const type = req.headers.get("content-type") ?? "";
  if (!type.startsWith("application/json")) {
    return { response: NextResponse.json({ error: "unsupported_media_type" }, { status: 415 }) };
  }
  const text = await req.text();
  if (text.length > MAX_BODY_BYTES) return { response: NextResponse.json({ error: "payload_too_large" }, { status: 413 }) };
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { response: NextResponse.json({ error: "invalid_json" }, { status: 400 }) };
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    return {
      response: NextResponse.json(
        { error: "validation_failed", fields: parsed.error.issues.map((i) => i.path.join(".")) },
        { status: 422 },
      ),
    };
  }
  return { data: parsed.data };
}

export const noStore = { "Cache-Control": "no-store" } as const;
