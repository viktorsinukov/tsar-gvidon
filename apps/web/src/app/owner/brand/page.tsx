import type { Metadata } from "next";
import { BRAND_CATEGORIES, brandFree, formatRub } from "@gvidon/shared";
import { requireOwner } from "@/server/owner";
import { dayMon, shortRange as range } from "@/lib/format";
import { ownerBrand, type OwnerBrandRow } from "@/server/brand";
import { BrandClient, type BrandCard } from "./BrandClient";

export const metadata: Metadata = { title: "★ Фирменные допы" };

function card(r: OwnerBrandRow, now: Date): BrandCard & { category: string } {
  const { item, stock } = r;
  const s = stock?.status ?? null;
  const placed = s === "placed";
  const statusText = !s
    ? "Не куплено"
    : s === "processing"
      ? "⏳ Заказ в обработке"
      : s === "awaiting"
        ? `🚚 Ожидаем поставку · ${stock?.arrivesOn ? dayMon(stock.arrivesOn) : ""}`
        : s === "arrived"
          ? "📦 Доставлено на стоянку"
          : placed
            ? "✓ Доступно клиентам всех ваших бань"
            : "Скрыто от клиентов";
  const statusFg = !s ? "#6f6a64" : placed ? "#3e6a4a" : s === "processing" || s === "awaiting" ? "#9a5b34" : s === "arrived" ? "#15263b" : "#7b3f22";
  const upcoming = r.busy.filter((b) => b.to > now).sort((a, b) => a.from.getTime() - b.from.getTime());
  const next = upcoming[0];
  const qty = stock?.qty ?? 0;
  let free = "";
  let busy = "";
  let busyFg = "#3e6a4a";
  if (s === "processing") free = "Дату поставки сообщит отдел закупок — появится здесь";
  else if (s === "awaiting") free = `Привезём на стоянку ${stock?.arrivesOn ? dayMon(stock.arrivesOn) : ""}. Дата может уточниться`;
  else if (s === "arrived") free = "Проверьте товар и нажмите «Разместить для клиента»";
  else if (s) {
    if (next) {
      const n = brandFree(qty, r.busy, next.from, next.to);
      const when = range(next.from, next.to);
      free = n > 0 ? `Свободно ${n} из ${qty} на ${when}` : `Все заняты на ${when} · свободно с ${dayMon(next.to)}`;
      busyFg = n > 0 ? "#3e6a4a" : "#8a2c2c";
      busy = upcoming.map((b) => `${b.qty > 1 ? `${b.qty} шт заняты` : "Занят"} ${range(b.from, b.to)} · ${b.bathTitle}, заказ ${b.orderNumber}`).join("; ");
    } else {
      free = `Свободно ${qty} из ${qty}`;
      busy = "Сейчас никем не забронировано";
    }
  }
  return {
    code: item.code,
    category: item.category,
    tag: item.tag,
    title: item.title,
    branding: item.branding,
    priceS: formatRub(item.price),
    rentS: (stock?.rent ?? item.rent) ? `${formatRub(stock?.rent ?? item.rent)}` : "в комплекте",
    status: s,
    statusText,
    statusFg,
    qty,
    free,
    busy,
    busyFg,
    bg: placed ? "#fbf3e0" : "#f6f3ee",
    border: placed ? "#c9962f" : s ? "#9a5b34" : "#e6e0d6",
    actions: r.actions,
  };
}

/** Прототип «5.8 ★ Фирменные допы»: каталог, покупка, размещение для клиентов, занятость по заказам. */
export default async function OwnerBrandPage() {
  const owner = await requireOwner();
  if (!owner) return null;
  const data = await ownerBrand(owner.session.userId);
  const now = new Date();
  const items = data.rows.map((r) => card(r, now));
  const cats = BRAND_CATEGORIES.map((c) => {
    const n = data.rows.filter((r) => r.item.category === c.id && r.stock).length;
    return { id: c.id, label: c.label, badge: n ? ` · ${n}` : "" };
  });
  return (
    <>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "12px" }}>
        <h1 className="ch">★ Фирменные допы «Царь Гвидон»</h1>
        <span className="muted" style={{ fontSize: "14px" }} data-testid="brand-owned">
          Куплено позиций: {data.owned} · для всех {data.baths} ваших бань
        </span>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: "10px", padding: "10px 14px", borderRadius: "12px", background: data.brandTariff ? "#e5f4e4" : "#fbebeb", border: `1.5px solid ${data.brandTariff ? "#3e6a4a" : "#8a2c2c"}` }} data-testid="brand-tariff">
        <span style={{ fontSize: "18px" }}>{data.brandTariff ? "✓" : "🔒"}</span>
        <span style={{ flex: 1, fontSize: "14px", lineHeight: "20px" }}>
          {data.brandTariff ? "Ваш тариф «Бренд» — фирменные допы доступны: покупайте и сдавайте в аренду." : "Фирменные допы доступны только на тарифе «Бренд» (комиссия 7 %). Сейчас кнопки неактивны."}
        </span>
        {!data.brandTariff && (
          <a href="/owner/services" style={{ fontWeight: 800, fontSize: "14px" }}>
            Перейти на «Бренд» →
          </a>
        )}
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "10px", padding: "10px 14px", borderRadius: "12px", background: "#f6f3ee", fontSize: "14px", lineHeight: "18px" }}>
        <strong style={{ whiteSpace: "nowrap" }}>Как работает:</strong>
        <span style={{ flex: "1 1 300px" }}>
          Инвентарь не привязан к бане — он общий для всех ваших бань и купелей. Клиент любой вашей бани может его заказать. Если вещь уже уехала к другому клиенту, на эти даты её не взять — клиент увидит, с какого числа она свободна. Нужно сдавать одновременно в несколько бань — купите несколько штук.
        </span>
      </div>
      <BrandClient cats={cats} items={items} brandTariff={data.brandTariff} />
      <span className="muted" style={{ fontSize: "12px" }}>
        Цены закупки и аренды — ориентировочные. Аренду для клиента владелец может изменить. Порча фиксируется в акте сдачи с фото и удерживается из залога клиента.
      </span>
    </>
  );
}
