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

    // Без приглашения «приветственный» бонус не начисляется
    expect(() => sql(insert("referral_welcome", 100000, `ref_welcome:${client}`))).toThrow();
    // Неизвестный вид, неправильный знак, сумма сверх потолка
    expect(() => sql(insert("gift", 500000, `gift:${client}`))).toThrow();
    expect(() => sql(insert("spend", 5000, `spend:x-${client}`))).toThrow();
    sql(`UPDATE users SET referred_by_id = '${inviter}' WHERE id = '${client}'`);
    expect(() => sql(insert("referral_welcome", 5000000, `ref_welcome:${client}`))).toThrow();
    // Ключ не по правилу — второе «приветствие» под другим ключом не пройдёт
    expect(() => sql(insert("referral_welcome", 100000, `another:${client}`))).toThrow();
    // Награда пригласившему без завершённого заказа приглашённого
    expect(() => sql(`INSERT INTO bonus_txs (id, user_id, amount, kind, idempotency_key) VALUES (gen_random_uuid(), '${inviter}', 100000, 'referral_inviter', 'ref_inviter:${client}')`)).toThrow();
    // Возврат бонусов без своего оплаченного заказа
    expect(() => sql(insert("refund", 10000, `refund:${client}`))).toThrow();

    // Законное начисление проходит, и только один раз
    sql(insert("referral_welcome", 100000, `ref_welcome:${client}`));
    expect(() => sql(insert("referral_welcome", 100000, `ref_welcome:${client}`))).toThrow();
    expect(sqlValue(`SELECT sum(amount) FROM bonus_txs WHERE user_id = '${client}'`)).toBe("100000");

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
