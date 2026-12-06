import { handleSecondFactor } from "@/server/secondFactorRoute";

export function POST(req: Request) {
  return handleSecondFactor(req, false);
}
