import type { MetadataRoute } from "next";

/** Установка сайта как приложения (PWA): иконка на экране, отдельное окно, пуш-уведомления. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Царь Гвидон — мобильные бани с доставкой",
    short_name: "Царь Гвидон",
    description: "Аренда мобильных бань с доставкой: заявки, заказы, выплаты",
    lang: "ru",
    start_url: "/account",
    scope: "/",
    display: "standalone",
    background_color: "#15263b",
    theme_color: "#15263b",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
