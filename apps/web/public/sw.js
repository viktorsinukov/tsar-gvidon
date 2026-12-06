/* global self, URL */
/* Service worker «Царь Гвидон»: показ пуш-уведомлений и переход по нажатию. Без кэширования страниц — данные всегда свежие. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = { title: "Царь Гвидон", body: "", url: "/" };
  try {
    data = { ...data, ...event.data.json() };
  } catch {
    /* пустое или нечитаемое сообщение — показываем общий заголовок */
  }
  // Переходить можно только внутри нашего сайта.
  const url = typeof data.url === "string" && data.url.startsWith("/") && !data.url.startsWith("//") ? data.url : "/";
  event.waitUntil(
    self.registration.showNotification(String(data.title).slice(0, 120), {
      body: String(data.body).slice(0, 300),
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      data: { url },
      lang: "ru",
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data && event.notification.data.url ? event.notification.data.url : "/", self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) if (c.url === url && "focus" in c) return c.focus();
      return self.clients.openWindow(url);
    }),
  );
});
