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

## Посмотреть сайт в GitHub Codespaces (демо)

1. На странице репозитория: **Code → Codespaces → Create codespace on main**.
2. Подождать 5–7 минут: сами поднимутся база, хранилище и сайт, загрузятся демо-данные.
3. Сайт откроется в новой вкладке (порт 3000 «Сайт» — вкладка **Ports**, если не открылся сам).
4. Золотая полоса сверху ведёт на страницу `/demo`: тестовые аккаунты (владельцы, клиент, водитель, администратор),
   SMS-коды для входа и код 2FA администратора. Настоящие SMS не отправляются, оплаты нет.

Демо-режим (`DEMO_MODE=1`) включается только для localhost и `*.app.github.dev` и только с `SMS_PROVIDER=file` —
на боевом домене сайт с ним не запустится. Секреты демо генерируются внутри Codespace (`.env.demo`, не коммитится).
Если Codespace перезапущен и сайт не открылся: `bash .devcontainer/start.sh`.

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
