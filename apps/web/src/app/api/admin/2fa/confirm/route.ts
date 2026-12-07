import { handleSecondFactor } from "@/server/secondFactorRoute";

/** Первое подтверждение кода из приложения-аутентификатора — включает 2FA сотрудника. */
export function POST(req: Request) {
  return handleSecondFactor(req, true);
}
