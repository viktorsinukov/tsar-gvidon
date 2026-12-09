import type { Metadata, Viewport } from "next";
import { HeaderGate } from "@/components/HeaderGate";
import { SiteHeader } from "@/components/brand/SiteHeader";
import { Manrope, Monomakh } from "next/font/google";
import { cookies, headers } from "next/headers";
import { CookieConsent } from "@/components/CookieConsent";
import { FooterGate } from "@/components/FooterGate";
import { SiteFooter } from "@/components/SiteFooter";
import "./globals.css";
import "@/styles/proto.css";

const manrope = Manrope({ subsets: ["latin", "cyrillic"], variable: "--font-manrope", display: "swap" });
// Заголовочный шрифт в духе древнерусского полуустава (как в прототипе главной).
const monomakh = Monomakh({ weight: "400", subsets: ["latin", "cyrillic"], variable: "--font-monomakh", display: "swap" });

/** Описание по умолчанию — только регионы, где сервис работает (без «по всей России»). */
const SITE_DESCRIPTION = "Баня приедет к вам: бочки, квадро, бани на колёсах, чаны и купели с доставкой в Москве и Подмосковье, Санкт-Петербурге, Краснодарском крае и Татарстане. Итоговая цена с доставкой сразу.";

export function generateMetadata(): Metadata {
  // До запуска сайт закрыт от поисковиков; открывается переменной SITE_INDEXABLE=1.
  const indexable = process.env.SITE_INDEXABLE === "1";
  return {
    title: { default: "Царь Гвидон — аренда мобильных бань с доставкой", template: "%s · Царь Гвидон" },
    description: SITE_DESCRIPTION,
    // Превью ссылок в Telegram, WhatsApp, VK по умолчанию; страницы с фото (карточка бани) задают своё
    openGraph: { type: "website", siteName: "Царь Гвидон", locale: "ru_RU", title: "Царь Гвидон — аренда мобильных бань с доставкой", description: SITE_DESCRIPTION, images: [{ url: "/img/og.jpg", width: 1200, height: 630, alt: "Мобильная баня-бочка на прицепе у озера" }] },
    twitter: { card: "summary_large_image", images: ["/img/og.jpg"] },
    robots: { index: indexable, follow: indexable },
    icons: { icon: "/icons/icon-192.png", apple: "/icons/apple-touch-icon.png" },
    appleWebApp: { capable: true, title: "Царь Гвидон", statusBarStyle: "black-translucent" },
    // Подтверждение прав в Яндекс Вебмастере и Google Search Console: код из кабинета — в переменные окружения
    verification: {
      ...(process.env.YANDEX_VERIFICATION ? { yandex: process.env.YANDEX_VERIFICATION } : {}),
      ...(process.env.GOOGLE_VERIFICATION ? { google: process.env.GOOGLE_VERIFICATION } : {}),
    },
    ...(process.env.APP_ORIGIN ? { metadataBase: new URL(process.env.APP_ORIGIN) } : {}),
  };
}

export const viewport: Viewport = { themeColor: "#15263b" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Чтение заголовков делает страницы динамическими: каждая получает свой nonce для CSP.
  const nonce = (await headers()).get("x-nonce") ?? "";
  const consentRaw = (await cookies()).get("gv_consent")?.value;
  const consent = consentRaw === "essential" || consentRaw === "analytics" ? consentRaw : null;
  return (
    <html lang="ru" className={`${manrope.variable} ${monomakh.variable}`}>
      <body className="flex min-h-dvh flex-col font-sans antialiased">
        {/* Для клавиатуры и экранных дикторов: первым по Tab — переход сразу к содержимому, мимо шапки и меню */}
        <a href="#content" className="gv-skip">
          Перейти к содержимому
        </a>
        {process.env.DEMO_MODE === "1" && (
          <a href="/demo" className="block bg-gold px-4 py-1 text-center text-sm font-medium text-navy" data-testid="demo-banner">
            Демо-версия: тестовые аккаунты и SMS-коды — здесь
          </a>
        )}
        <CookieConsent metrikaId={process.env.YM_COUNTER_ID ?? ""} nonce={nonce} initial={consent} />
        <HeaderGate>
          <SiteHeader />
        </HeaderGate>
        <div className="flex-1" id="content" tabIndex={-1}>
          {children}
        </div>
        <FooterGate>
          <SiteFooter />
        </FooterGate>
      </body>
    </html>
  );
}
