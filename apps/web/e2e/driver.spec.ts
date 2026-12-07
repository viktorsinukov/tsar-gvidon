import { expect, test, type Page } from "@playwright/test";
import { call, iso, lastCode, login, mskLocal, photoFiles, publishedBath, randomPhone, staffIp, staffWith2FA, uploadActPhotos } from "./helpers";

const ORIGIN = "http://localhost:3100";
const rubText = (rub: number) => new RegExp(`^${rub.toLocaleString("ru-RU").replace(/\s/g, "\\s")}\\s₽$`);

async function uploadDoc(page: Page, docType: string) {
  const [f] = await photoFiles();
  const r = await page.request.post("/api/media", { headers: { origin: ORIGIN }, multipart: { kind: "document", docType, file: f! } });
  expect(r.status()).toBe(201);
}

test.describe("Этап 7: кабинет водителя", () => {
  test("регистрация → проверка → лента → «Взять» и встречная цена → акты водителем → деньги водителю и владельцу", async ({ browser }) => {
    test.setTimeout(300_000);
    const title = `Баня для водителя ${Date.now()}`;
    const { id: bathId, owner } = await publishedBath(browser, title, "198.51.100.80");

    // Клиент заказывает доставку в Звенигород (за пределами бесплатных 10 км)
    const clientCtx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.81" } });
    const client = await clientCtx.newPage();
    const clientPhone = randomPhone();
    await login(client, clientPhone);
    await expect(client).toHaveURL(/\/account$/);
    const o = await call(client, "POST", "/api/orders", {
      bathId,
      deliveryAt: iso(mskLocal(6, 12)),
      pickupAt: iso(mskLocal(7, 12)),
      selfPickup: false,
      address: { text: "Звенигород, ул. Московская, 1", lat: 55.7297, lng: 36.8555 },
      extras: [],
    });
    expect(o.status).toBe(201);
    const orderId = o.data.id as string;
    expect((await call(owner, "POST", `/api/orders/${orderId}/confirm`)).status).toBe(200);
    const view = await call(owner, "GET", `/api/orders/${orderId}`);
    const lines = view.data.lines as { title: string; total: number }[];
    const legAmount = lines.find((l) => l.title.startsWith("Доставка"))!.total;
    expect(lines.find((l) => l.title.startsWith("Забор"))!.total).toBe(legAmount);
    expect(legAmount).toBeGreaterThan(0);

    // Водитель регистрируется
    const driverCtx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.82" } });
    const driver = await driverCtx.newPage();
    await login(driver, randomPhone());
    await expect(driver).toHaveURL(/\/account$/);
    await driver.getByRole("link", { name: "Стать водителем" }).click();
    await driver.getByLabel("Имя").fill("Пётр Возилов");
    await driver.getByLabel("Статус").selectOption("self_employed");
    await driver.getByLabel("ИНН").fill("500100732259");
    await driver.getByLabel("Город базы").fill("Истра");
    await driver.getByLabel("Радиус работы, км").fill("50");
    await driver.getByLabel("Стаж вождения, лет").fill("12");
    await driver.getByRole("checkbox", { name: /BE/ }).check();
    await driver.getByRole("checkbox", { name: /правила/ }).check();
    await driver.getByRole("button", { name: "Стать водителем" }).click();
    await expect(driver).toHaveURL(/\/driver\/profile$/);
    await expect(driver.getByTestId("driver-verification")).toHaveText("на проверке");

    // До проверки лента закрыта, «Взять» запрещён на сервере
    await driver.goto("/driver");
    await expect(driver.getByText("Лента откроется после проверки документов.")).toBeVisible();

    // Документы водителя и машина с фаркопом
    for (const t of ["license_front", "license_back", "selfie_license", "self_employed"]) await uploadDoc(driver, t);
    const wrongDoc = await driver.request.post("/api/media", { headers: { origin: ORIGIN }, multipart: { kind: "document", docType: "osago", file: (await photoFiles())[0]! } });
    expect(wrongDoc.status()).toBe(403); // документ машины без машины
    await driver.goto("/driver/vehicles");
    const form = driver.getByTestId("vehicle-form");
    await form.getByLabel("Марка").fill("Лада");
    await form.getByLabel("Модель").fill("Нива");
    await form.getByLabel("Год выпуска").fill("2021");
    await form.getByLabel("Госномер").fill("А123ВС77");
    await form.getByLabel("VIN").fill("XTA21214051234567");
    await form.getByLabel("Допустимая масса прицепа, кг").fill("1500");
    await form.getByLabel("ОСАГО действует до").fill(mskLocal(200, 12).slice(0, 10));
    await form.getByRole("button", { name: "Добавить" }).click();
    await expect(driver.getByTestId("vehicle")).toContainText("VIN …4567");
    await expect(driver.getByTestId("vehicle-status")).toHaveText("на проверке");
    // СТС — через интерфейс карточки машины
    const stsFront = driver.getByTestId("vehicle").getByLabel("СТС — лицевая сторона");
    const [f1, f2] = await photoFiles();
    await stsFront.setInputFiles(f1!);
    await expect(driver.getByTestId("vehicle").getByTestId("doc-sts_front")).toContainText("загружено");
    await driver.getByTestId("vehicle").getByLabel("СТС — оборот").setInputFiles(f2!);
    await expect(driver.getByTestId("vehicle").getByTestId("doc-sts_back")).toContainText("загружено");

    // Модератор допускает водителя и машину; VIN виден только здесь
    const adminCtx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": staffIp() } });
    const admin = await adminCtx.newPage();
    await staffWith2FA(admin, "moderator");
    await admin.goto("/admin/drivers");
    const card = admin.getByTestId("driver-card").filter({ hasText: "Пётр Возилов" });
    await expect(card).toContainText("XTA21214051234567");
    await card.getByTestId("driver-decision").getByRole("button", { name: "Допустить водителя" }).click();
    await expect(card.getByTestId("driver-decision")).toHaveCount(0);
    await card.getByTestId("vehicle-decision").getByRole("button", { name: "Транспорт проверен" }).click();
    await expect(admin.getByTestId("driver-card").filter({ hasText: "Пётр Возилов" })).toHaveCount(0);

    // Водитель выходит на линию — рейсов ещё нет: владелец пока везёт сам
    await driver.goto("/driver");
    await driver.getByLabel("На линии").check();
    await expect(driver.getByLabel("На линии")).toBeChecked();
    await expect(driver.getByTestId("feed-item").filter({ hasText: title })).toHaveCount(0);

    // Владелец отдаёт оба плеча водителям портала
    await owner.goto(`/owner/orders/${orderId}`);
    const logistics = owner.getByTestId("logistics");
    await logistics.getByTestId("leg-delivery").getByRole("button", { name: "Найти водителя портала" }).click();
    await expect(logistics.getByTestId("leg-delivery").getByTestId("leg-status")).toHaveText("ищем водителя");
    await logistics.getByTestId("leg-pickup").getByRole("button", { name: "Найти водителя портала" }).click();
    await expect(logistics.getByTestId("leg-pickup").getByTestId("leg-status")).toHaveText("ищем водителя");

    // Лента: оба плеча, сумма за вычетом 10 %
    await driver.reload();
    const items = driver.getByTestId("feed-item").filter({ hasText: title });
    await expect(items).toHaveCount(2);
    const net = legAmount - Math.round(legAmount / 10);
    await expect(items.first().getByTestId("feed-net")).toHaveText(rubText(Math.round(net / 100)));
    await driver.getByTestId("fit-filter").click();
    await expect(driver.getByTestId("feed-item").filter({ hasText: title })).toHaveCount(2);

    // «Взять» доставку; повторно взять нельзя
    const delivery = driver.getByTestId("feed-item").filter({ hasText: title }).filter({ hasText: "Доставка" });
    await delivery.getByRole("button", { name: "Взять" }).click();
    await expect(driver.getByTestId("feed-item").filter({ hasText: title })).toHaveCount(1);

    // Встречная цена на забор: +190 ₽ к оплаченному клиентом
    const counterRub = Math.round(legAmount / 100) + 190;
    const pickup = driver.getByTestId("feed-item").filter({ hasText: title });
    await pickup.getByRole("button", { name: "Предложить цену" }).click();
    await pickup.getByLabel("Ваша цена").fill(String(counterRub));
    await pickup.getByRole("button", { name: "Отправить" }).click();
    await expect(pickup.getByTestId("my-offer")).toContainText(`${counterRub} ₽`);

    // Владелец принимает встречную цену
    await owner.reload();
    await expect(logistics.getByTestId("leg-delivery").getByTestId("leg-status")).toContainText("Пётр Возилов");
    const offer = logistics.getByTestId("leg-pickup").getByTestId("offer");
    await expect(offer).toContainText("190 ₽ удержится из вашей выплаты");
    await offer.getByRole("button", { name: "Принять" }).click();
    await expect(logistics.getByTestId("leg-pickup").getByTestId("leg-status")).toContainText("Пётр Возилов");
    // Владелец больше не составляет акт выдачи — это плечо водителя
    const ownerAct = await call(owner, "POST", `/api/orders/${orderId}/acts`, { stage: "handover", checks: { kit: { brooms: true } }, notes: "", decision: null });
    expect(ownerAct.status).toBe(403);

    // Мои рейсы: два рейса, телефон клиента скрыт до 3 ч до доставки, «В навигатор»
    await driver.goto("/driver/trips");
    await expect(driver.getByTestId("my-trip").filter({ hasText: title })).toHaveCount(2);
    // Прототип 8.5: лист погрузки владельца у ближайшей доставки, время выезда, «В навигатор»
    await expect(driver.getByTestId("trip-panel")).toContainText("лист погрузки");
    await expect(driver.getByTestId("driver-packing")).toContainText("Огнетушитель");
    await driver.getByRole("link", { name: /^Лист погрузки: рейс/ }).last().click();
    await expect(driver.getByTestId("trip-panel")).toContainText("что забрать");
    await expect(driver.getByRole("navigation", { name: "Кабинет водителя" }).getByRole("link", { name: /^Забор \d+ · приёмка$/ })).toBeVisible();
    await driver.goto("/driver/calendar");
    await expect(driver.getByTestId("driver-calendar")).toContainText(title);
    await expect(driver.getByTestId("driver-day")).toContainText("маршрут");
    await expect(driver.getByTestId("day-navigator")).toHaveAttribute("href", /yandex\.ru\/maps\/\?rtext=/);
    await driver.getByRole("link", { name: "Следующий месяц" }).click();
    await driver.getByRole("link", { name: "Предыдущий месяц" }).click();
    await driver.goto("/driver/profile");
    await driver.getByRole("link", { name: "Транспорт: авто и прицеп" }).click();
    await expect(driver.getByTestId("vehicle").first()).toBeVisible();
    await driver.goto(`/driver/trips/${orderId}`);
    await expect(driver.getByTestId("client-phone")).toContainText("откроется за 3 часа");
    await expect(driver.getByTestId("navigator")).toHaveAttribute("href", /yandex\.ru\/maps\/\?rtext=/);

    // Водитель выехал и составил акт выдачи в интерфейсе; клиент подписал
    await driver.getByRole("button", { name: "Выехал к клиенту" }).click();
    await expect(driver.getByTestId("order-status")).toHaveText(/в пути/i);
    const hForm = driver.getByTestId("act-form-handover");
    await hForm.getByLabel("Фото: handover").setInputFiles(await photoFiles());
    await expect(hForm.getByTestId("act-photos-handover").locator("img")).toHaveCount(2);
    await hForm.getByRole("button", { name: "Отправить клиенту на подпись" }).click();
    await expect(driver.getByTestId("act-handover").getByTestId("act-status")).toHaveText("ждёт подписи клиента");
    const acts = await call(client, "GET", `/api/orders/${orderId}/acts`);
    const handoverId = (acts.data.acts as { id: string; stage: string }[]).find((a) => a.stage === "handover")!.id;
    expect((await call(client, "POST", `/api/acts/${handoverId}/sign`, { code: await lastCode(clientPhone) })).status).toBe(200);

    // Клиент сдаёт, водитель составляет акт забора, клиент подписывает → заказ завершён
    const r = await call(client, "POST", `/api/orders/${orderId}/acts`, { stage: "return", checks: { condition: "clean" }, notes: "", decision: null });
    await uploadActPhotos(client, r.data.id as string);
    expect((await call(client, "POST", `/api/acts/${r.data.id as string}/submit`)).status).toBe(200);
    const p = await call(driver, "POST", `/api/orders/${orderId}/acts`, { stage: "pickup", checks: {}, notes: "", decision: "agree" });
    expect(p.status).toBe(200);
    await uploadActPhotos(driver, p.data.id as string);
    expect((await call(driver, "POST", `/api/acts/${p.data.id as string}/request-signature`)).status).toBe(200);
    expect((await call(client, "POST", `/api/acts/${p.data.id as string}/sign`, { code: await lastCode(clientPhone) })).status).toBe(200);

    // Деньги водителя: оба плеча минус 10 %
    const counter = counterRub * 100;
    const accrued = legAmount + counter;
    const withheld = Math.round(legAmount / 10) + Math.round(counter / 10);
    await driver.goto("/driver/payouts");
    await expect(driver.getByTestId("sum-accrued")).toHaveText(rubText(Math.round(accrued / 100)));
    await expect(driver.getByTestId("sum-withheld")).toHaveText(rubText(Math.round(withheld / 100)));
    await expect(driver.getByTestId("sum-total")).toHaveText(rubText(Math.round((accrued - withheld) / 100)));

    // Владелец: аренда без доставки (её получили водители), комиссия 15 % и разница встречной цены 190 ₽
    await owner.goto("/owner/payouts");
    await expect(owner.getByTestId("sum-accrued")).toHaveText(/^10\s000\s₽$/);
    await expect(owner.getByTestId("sum-withheld")).toHaveText(/^1\s690\s₽$/);
    await expect(owner.getByTestId("ledger-rows")).toContainText("Встречная цена водителя");

    await driver.goto("/driver/trips");
    await expect(driver.getByTestId("my-trip").filter({ hasText: title })).toHaveCount(0);
  });
});
