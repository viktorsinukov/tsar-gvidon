import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { expect, test } from "@playwright/test";
import { login, randomPhone, sql, sqlValue } from "./helpers";

const run = promisify(execFile);
const psql = (statement: string) => run("psql", [process.env.DATABASE_URL as string, "-v", "ON_ERROR_STOP=1", "-c", statement]);

/** Бонусы на уровне базы: без основания не начислить, в минус не уйти, историю не переписать. */
test.describe("Бонусный баланс защищён базой", () => {
  test("начислить без основания, изменить или стереть проводку нельзя; списать больше баланса — тоже", async ({ browser }) => {
    test.setTimeout(90_000);
    // Отдельный контекст на каждого: страница входа запоминает прошлый номер и делает поле только для чтения
    const headers = { extraHTTPHeaders: { "x-forwarded-for": "198.51.100.88" } };
    const inviterCtx = await browser.newContext(headers);
    const ctx = await browser.newContext(headers);
    const inviterPhone = randomPhone();
    const clientPhone = randomPhone();
    // Ждём завершения входа: аккаунт создаётся ответом сервера, а не нажатием кнопки
    const inviterPage = await inviterCtx.newPage();
    await login(inviterPage, inviterPhone);
    await expect(inviterPage).toHaveURL(/\/account$/);
    await inviterCtx.close();
    const clientPage = await ctx.newPage();
    await login(clientPage, clientPhone);
    await expect(clientPage).toHaveURL(/\/account$/);
    const inviter = sqlValue(`SELECT id FROM users WHERE phone = '+7${inviterPhone}'`);
    const client = sqlValue(`SELECT id FROM users WHERE phone = '+7${clientPhone}'`);
    // Без найденных пользователей проверки «нельзя» прошли бы впустую
    expect(inviter).toMatch(/^[0-9a-f-]{36}$/);
    expect(client).toMatch(/^[0-9a-f-]{36}$/);
    const insert = (kind: string, amount: number, key: string, order = "NULL") =>
      `INSERT INTO bonus_txs (id, user_id, amount, kind, idempotency_key, order_id) VALUES (gen_random_uuid(), '${client}', ${amount}, '${kind}', '${key}', ${order})`;

    // «Приветственный» бонус за приглашение больше не начисляется никому (с 11.12.2026)
    expect(() => sql(insert("referral_welcome", 100000, `ref_welcome:${client}`))).toThrow();
    // Рекламный бонус — только пришедшему по активной рекламной ссылке
    expect(() => sql(insert("ad_welcome", 100000, `ad_welcome:${client}`))).toThrow();
    // Неизвестный вид, неправильный знак, сумма сверх потолка
    expect(() => sql(insert("gift", 500000, `gift:${client}`))).toThrow();
    expect(() => sql(insert("spend", 5000, `spend:x-${client}`))).toThrow();
    // Рекламная кампания: клиент пришёл по активной ссылке
    const campaign = sqlValue(`SELECT gen_random_uuid()`);
    sql(`INSERT INTO ad_campaigns (id, code, title) VALUES ('${campaign}', substr(md5(random()::text), 1, 8), 'e2e bonus-guard')`);
    sql(`UPDATE users SET ad_campaign_id = '${campaign}' WHERE id = '${client}'`);
    // Сверх 1 000 ₽ и под чужим ключом — нельзя
    expect(() => sql(insert("ad_welcome", 100001, `ad_welcome:${client}`))).toThrow();
    expect(() => sql(insert("ad_welcome", 100000, `another:${client}`))).toThrow();
    // Выключенная кампания — бонуса нет
    sql(`UPDATE ad_campaigns SET active = false WHERE id = '${campaign}'`);
    expect(() => sql(insert("ad_welcome", 100000, `ad_welcome:${client}`))).toThrow();
    sql(`UPDATE ad_campaigns SET active = true WHERE id = '${campaign}'`);
    // Возврат бонусов без своего оплаченного заказа
    expect(() => sql(insert("refund", 10000, `refund:${client}`))).toThrow();

    // Законное начисление проходит, и только один раз
    sql(insert("ad_welcome", 100000, `ad_welcome:${client}`));
    expect(() => sql(insert("ad_welcome", 100000, `ad_welcome:${client}`))).toThrow();
    expect(sqlValue(`SELECT sum(amount) FROM bonus_txs WHERE user_id = '${client}'`)).toBe("100000");

    // Не больше 1 000 ₽ на клиента: приглашённому рекламный бонус не положен
    sql(`UPDATE users SET ad_campaign_id = '${campaign}', referred_by_id = '${client}' WHERE id = '${inviter}'`);
    expect(() => sql(`INSERT INTO bonus_txs (id, user_id, amount, kind, idempotency_key) VALUES (gen_random_uuid(), '${inviter}', 100000, 'ad_welcome', 'ad_welcome:${inviter}')`)).toThrow();
    // Награда пригласившему без завершённого заказа приглашённого — нельзя
    sql(`UPDATE users SET referred_by_id = '${inviter}' WHERE id = '${client}'`);
    expect(() => sql(`INSERT INTO bonus_txs (id, user_id, amount, kind, idempotency_key) VALUES (gen_random_uuid(), '${inviter}', 100000, 'referral_inviter', 'ref_inviter:${client}')`)).toThrow();

    // Бонус за согласие на рекламу (с 11.12.2026): только при действующем согласии, один раз, не больше 500 ₽
    const consentBonus = (amount: number, key = `consent_bonus:${inviter}`) =>
      `INSERT INTO bonus_txs (id, user_id, amount, kind, idempotency_key) VALUES (gen_random_uuid(), '${inviter}', ${amount}, 'consent_bonus', '${key}')`;
    expect(() => sql(consentBonus(30000))).toThrow();
    sql(`INSERT INTO consents (id, user_id, kind, version) VALUES (gen_random_uuid(), '${inviter}', 'marketing', 'marketing-2026-12')`);
    expect(() => sql(consentBonus(50001))).toThrow();
    expect(() => sql(consentBonus(30000, `consent_bonus:${client}`))).toThrow();
    sql(consentBonus(30000));
    expect(() => sql(consentBonus(30000))).toThrow();
    // Отозвал и согласился снова — второго бонуса нет: ключ один на человека
    sql(`UPDATE consents SET revoked_at = now() WHERE user_id = '${inviter}' AND kind = 'marketing'`);
    expect(() => sql(consentBonus(30000))).toThrow();
    expect(sqlValue(`SELECT sum(amount) FROM bonus_txs WHERE user_id = '${inviter}'`)).toBe("30000");

    // Историю не переписать: изменить, удалить, очистить таблицу
    expect(() => sql(`UPDATE bonus_txs SET amount = 999999 WHERE user_id = '${client}'`)).toThrow();
    expect(() => sql(`DELETE FROM bonus_txs WHERE user_id = '${client}'`)).toThrow();
    // TRUNCATE ждал бы исключительную блокировку таблицы, которую читают параллельные тесты, — проверяем, что запрет стоит
    expect(sqlValue(`SELECT count(*) FROM pg_trigger WHERE tgname IN ('bonus_txs_no_truncate', 'ledger_entries_no_truncate', 'audit_log_no_truncate')`)).toBe("3");

    // Больше баланса не списать
    expect(() => sql(insert("spend", -100001, `spend:big-${client}`))).toThrow();

    // Два одновременных списания всего баланса: проходит ровно одно, баланс не уходит в минус
    const spendAll = (n: number) => psql(`BEGIN; ${insert("spend", -100000, `spend:race${n}-${client}`)}; SELECT pg_sleep(0.5); COMMIT;`);
    const results = await Promise.allSettled([spendAll(1), spendAll(2)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(sqlValue(`SELECT sum(amount) FROM bonus_txs WHERE user_id = '${client}'`)).toBe("0");
    await ctx.close();
  });
});
