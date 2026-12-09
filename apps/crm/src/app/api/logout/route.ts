import { NextResponse } from "next/server";
import { logout } from "@/server/auth";

export async function POST(req: Request) {
  await logout(req.headers);
  const base = process.env.CRM_ORIGIN ?? new URL(req.url).origin;
  return NextResponse.redirect(`${base}/login`, { status: 303 });
}
