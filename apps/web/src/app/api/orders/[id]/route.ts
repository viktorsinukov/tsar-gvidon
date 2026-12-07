import { NextResponse } from "next/server";
import { noStore } from "@/server/http";
import { orderFor, orderView } from "@/server/orders";
import { currentSession } from "@/server/session";

/** Заказ для клиента или владельца; телефон второй стороны — за 3 часа до доставки. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await currentSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: noStore });
  const loaded = await orderFor((await params).id, session.userId);
  // Водитель видит заказ только в кабинете водителя, без цен аренды и данных владельца.
  if (!loaded || loaded.as === "driver") return NextResponse.json({ error: "not_found" }, { status: 404, headers: noStore });
  return NextResponse.json(orderView(loaded), { headers: noStore });
}
