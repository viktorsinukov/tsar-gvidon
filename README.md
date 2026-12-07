# Царь Гвидон

Маркетплейс аренды мобильных бань с доставкой: сайт, кабинеты клиента, владельца, водителя и банщика, админка, мобильные приложения.

ТЗ: «Царь Гвидон — ТЗ для разработчика (итоговое)». Безопасность: [SECURITY.md](SECURITY.md).

## Структура

```
apps/web          сайт, кабинеты и API (Next.js + TypeScript + Tailwind)
packages/shared   правила: деньги, цены, доставка, отмены, комиссии, коды, фильтр контактов (с тестами)
packages/db       схема базы (Prisma + PostgreSQL/PostGIS) и миграции
```

Позже: `apps/worker` (таймеры на Redis), `apps/mobile` (Expo).

## Запуск локально

Нужны Node.js 22, pnpm 10 и Docker.

```bash
cp .env.example .env              # заполнить OTP_PEPPER и SESSION_SECRET: openssl rand -base64 48
docker compose up -d              # PostgreSQL с PostGIS и Redis
pnpm install
pnpm db:deploy                    # применить миграции
pnpm dev                          # http://localhost:3000
```

В разработке SMS не отправляются: код входа печатается в консоли сервера.

## Проверки

```bash
pnpm typecheck                    # типы во всех пакетах
pnpm test                         # юнит-тесты правил расчёта
pnpm --filter @gvidon/web e2e     # сквозные тесты в браузере (нужны база и сборка)
```

Все проверки запускаются в GitHub Actions на каждый push. В main — только через pull request с зелёными проверками.

## Документация

- [API (OpenAPI 3.1)](docs/api/README.md) — создаётся из кода: `pnpm --filter @gvidon/web openapi`
- [Карта кнопок](docs/qa/button-map.md) — каждая кнопка и тест, который её нажимает
- [Безопасность](SECURITY.md), [развёртывание](docs/deploy.md)
