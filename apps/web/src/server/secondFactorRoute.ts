import "server-only";
import { NextResponse } from "next/server";
import { z } from "zod";
import { noStore, parseJson } from "./http";
import { currentSession } from "./session";
import { adminNetworkAllowed, checkSecondFactor } from "./staff";
import { prisma } from "@gvidon/db";

const Body = z.object({ code: z.string().regex(/^\d{6}$/) }).strict();
const STATUS = { invalid_code: 401, too_many_attempts: 429, not_ready: 409 } as const;

export async function handleSecondFactor(req: Request, confirm: boolean) {
  if (!adminNetworkAllowed(req.headers)) return new NextResponse("Not found", { status: 404 });
  const session = await currentSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: noStore });
  const isStaff =
    (await prisma.staffMember.count({ where: { userId: session.userId } })) +
    (await prisma.staffCustomRoleMember.count({ where: { userId: session.userId } }));
  if (!isStaff) return new NextResponse("Not found", { status: 404 });
  const parsed = await parseJson(req, Body);
  if ("response" in parsed) return parsed.response;
  const r = await checkSecondFactor(session, parsed.data.code, req.headers, confirm);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: STATUS[r.error], headers: noStore });
  return NextResponse.json({ ok: true }, { headers: noStore });
}
