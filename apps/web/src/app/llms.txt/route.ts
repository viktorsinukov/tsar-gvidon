import { CITIES, citySlug } from "@gvidon/shared";
import { GUIDES } from "@/content/guides";

export const dynamic = "force-dynamic";

/** llms.txt — краткое описание сервиса для ИИ-поисковиков (ChatGPT, Perplexity, Яндекс Нейро). */
export function GET() {
  const base = process.env.APP_ORIGIN ?? "http://localhost:3000";
  const text = `# Царь Гвидон

> Сеть мобильных бань: аренда бань-бочек, квадро, бань на колёсах, чанов и купелей с доставкой и установкой. Клиент указывает адрес и даты и сразу видит свободные бани с итоговой ценой вместе с доставкой. Владелец подтверждает бронь за 10 минут, залог хранится у сервиса и возвращается после сдачи бани.

Регионы: Москва и Подмосковье, Санкт-Петербург, Краснодарский край, Татарстан.

## Клиентам
- [Найти баню](${base}/search): свободные бани на ваши даты с ценой и доставкой
- [Как это работает](${base}/kak-eto-rabotaet)
- [Вопросы и ответы](${base}/voprosy)
- [Подарочные сертификаты](${base}/sertifikaty)
- [Корпоративы](${base}/korporativy): несколько бань и чанов одним заказом
- [Контакты](${base}/kontakty)

## Города
${CITIES.map((c) => `- [Аренда бани: ${c.name}](${base}/arenda-bani/${citySlug(c.name)})`).join("\n")}

## Гиды
${GUIDES.map((g) => `- [${g.title}](${base}/gidy/${g.slug})`).join("\n")}

## Владельцам бань
- [Как сдавать баню через сервис](${base}/vladeltsam)
`;
  return new Response(text, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" } });
}
