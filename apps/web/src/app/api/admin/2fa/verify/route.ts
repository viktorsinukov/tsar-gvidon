import { handleSecondFactor } from "@/server/secondFactorRoute";

/** Ввод кода 2FA в начале смены (действует 12 часов). */
export function POST(req: Request) {
  return handleSecondFactor(req, false);
}
