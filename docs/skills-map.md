# Карта скилов: какой навык подключать к какой задаче

Правило (см. `CLAUDE.md`): **перед каждой задачей — подбор скилов**. Агент `skills-scout` или Никола смотрит тип задачи в таблице, подключает скилы «для работы» до начала и скилы «для проверки» до сдачи. Если подходящего нет — ищет в каталоге (SearchSkills, SearchPlugins, `zizi-skills:find-skills`) и предлагает Виктору установить.

## 1. Тип задачи → скилы

| Тип задачи | Скилы для работы | Скилы для проверки результата |
|---|---|---|
| Код: новая функция, правка | `zizi-skills:planning`, `zizi-skills:tdd-skill`, `zizi-skills:source-driven-development` | `zizi-skills:code-quality`, `ui-design-review:ui-review` (если есть экран) |
| Деньги, оплата, выплаты | `zizi-skills:integrations`, `zizi-skills:tdd-skill` | `zizi-skills:security-and-hardening` (путь денег — второй независимый проверяющий), `finance:reconciliation` |
| Права, вход, вебхуки, загрузка файлов, заголовки | `zizi-skills:security-and-hardening` | `zizi-skills:security-and-hardening` (негативный и позитивный тест на каждый контроль) |
| База, запросы, миграции, CRM-отчёты | `zizi-skills:database-optimization` | `zizi-skills:code-quality` |
| Инфраструктура, CI, Docker, Terraform | `zizi-skills:infrastructure` | `zizi-skills:security-and-hardening` |
| Интеграции: ЮKassa, SMS, телефония, Telegram, почта | `zizi-skills:integrations` | `zizi-skills:security-and-hardening`, `zizi-skills:monitoring` |
| Мониторинг, оповещения, журналы | `zizi-skills:monitoring` | — |
| Дизайн, экраны, мобильная версия | `design:design-critique`, `zizi-skills:design-guide`, `frontend-design` | `design:accessibility-review`, `ui-design-review:ui-review` |
| Тексты интерфейса, ошибки, кнопки | `design:ux-copy` | `zizi-skills:plain-language` |
| SEO, страницы городов | `searchfit-seo:seo-audit`, `searchfit-seo:on-page-seo` | `claude-site-audit:site-audit` |
| Юридические тексты, оферты, согласия | агент `lawyer`, `legal:compliance-check` | `legal:legal-risk-assessment`; финальное слово — живой юрист |
| Регламенты, скрипты, база знаний | агенты `support`, `call-center`, `customer-support:kb-article` | `legal:compliance-check` (ПДн, звонки), `zizi-skills:plain-language` |
| Продажи, привлечение владельцев | агент `sales`, `zizi-skills:first-customers` | `legal:compliance-check` (38-ФЗ, 41-ФЗ — звонки и рассылки) |
| Маркетинг, посты, лендинги | агент `smm`, `marketing:content-creation`, `zizi-skills:marketing` | `marketing:brand-review`, `legal:compliance-check` (маркировка рекламы) |
| Цифры, воронка, дашборды | агент `analyst`, `data:analyze`, `zizi-skills:data-analytics` | `data:validate-data` |
| Бухгалтерия, налоги | агент `accountant`, `finance:*` | `finance:reconciliation`; финальное слово — живой бухгалтер |
| Документы (ТЗ, планы, чек-листы) | Docs, `zizi-skills:information-architecture` | `zizi-skills:plain-language` |
| Большие многошаговые работы | `zizi-skills:orchestration`, `zizi-skills:planning` | `zizi-skills:status-update` |

## 2. Сверка уже сделанного (10.12.2026)

Что проверено дополнительными скилами и что стоит в очереди. Очередь разбирает `skills-scout` по порядку, найденное — задачей на дашборд.

| Работа | Скил проверки | Итог |
|---|---|---|
| Платежи и сверка с ЮKassa (PR #77) | `security-and-hardening` | негативная проверка показала: песочница читает нашу же запись и расхождение в ней не смоделировать; расхождения доказывает юнит-тест, вживую — сверка с настоящей ЮKassa |
| Регламент колл-центра | `legal:compliance-check` | добавлены маркировка звонков (41-ФЗ), согласие на звонки, запись разговоров; задачи t155, t156 |
| Вход на сайт: согласие на ПДн | `legal:compliance-check` | одна галочка вместе с условиями — нарушает требование отдельного согласия с 01.09.2025 → t155 |
| Обзвон базы владельцев | `legal:compliance-check` | нужно предварительное согласие и маркировка → пометка в t068 |
| Шаблоны ответов и база знаний | `plain-language` (10.12.2026) | цифры регламента совпадают с `settings.ts` (шкала отмены, штрафы, 10 мин, 15 мин на оплату). Найдено: в FAQ сайта «А если владелец подведёт?» было «деньги не списываются», а после подтверждения деньги уже списаны и возвращаются на карту — исправлено в `site.ts`; в регламенте ссылка «сроки по жалобам (п. 5)» ведёт не туда (жалобы — п. 6), «полоса отмены» — внутренний термин в ответе клиенту, нет сценариев «не могу зарегистрироваться» (две галочки, #78), «расхождение сверки ЮKassa» (#77) и запросов по ПДн (отзыв согласия, удаление, сведения) → t158, t159. В документе «Шаблоны ответов и база знаний» «iCal» в ответе владельцу заменено понятными словами (ссылка календаря Авито, Google, Яндекса). `kb-article` — в очереди: статей базы знаний пока нет, кроме FAQ |
| CRM и сайт: права, вход, вебхук телефонии, адрес клиента | `security-and-hardening` | найдено: адрес клиента брался из левой (подделываемой) записи X-Forwarded-For — обход списка сетей админки и CRM и лимитов; исправлено (PR «Адрес клиента за прокси»). Вход в CRM по одноразовому токену и вебхук по секрету — без замечаний |
| CRM: запросы и отчёты | `database-optimization` | найдено: автоматизация проверяла привязку к сайту у одних и тех же 100 контактов — остальные не доходили до проверки; исправлено очередью `relink_checked_at`. Без замечаний: отчёты по дням считаются в МСК (`AT TIME ZONE`), индексы под списки сделок, задач и звонков есть. На потом (при росте): поиск контактов по части имени — индекс pg_trgm; список обращений считает последнее сообщение по каждому — материализовать |
| Сайт целиком | `claude-site-audit:site-audit`, `ui-design-review:ui-review` | в очереди (после приёмки Виктора) |
| Инфраструктура: Actions по SHA, образы по digest | `security-and-hardening`, `infrastructure` | сделано 10.12.2026: 7 действий по SHA, node/postgis/seaweedfs/trivy/gitleaks по дайджесту, Dependabot для docker и docker-compose, шаг CI запрещает теги. Осталось: redis в docker-compose (только разработка) — дайджест закрепит Dependabot; установка `yc` в deploy.yml через `curl | bash` — заменить на версию с проверкой контрольной суммы, когда появится облако |
| Оферты и политика ПДн (черновики) | `legal:legal-risk-assessment` | сделано 11.12.2026: 15 рисков, критический — 289-ФЗ (t166); высокие — письменное согласие на анкету здоровья, нет соглашения о ПЭП для актов, обязанности агрегатора (ЗоЗПП), удержание при отмене, схема денег, нет оферты банщика, реквизиты. Итог — документ проекта «Юридическая проверка оферт и политики — замечания (черновик)», передать юристу |
