import type { Metadata, Viewport } from "next";
import { HeaderGate } from "@/components/HeaderGate";
import { SiteHeader } from "@/components/brand/SiteHeader";
import { Manrope, Monomakh } from "next/font/google";
import { headers } from "next/headers";
import { CookieConsent } from "@/components/CookieConsent";
import { FooterGate } from "@/components/FooterGate";
import { SiteFooter } from "@/components/SiteFooter";
import "./globals.css";
import "@/styles/proto.css";

const manrope = Manrope({ subsets: ["latin", "cyrillic"], variable: "--font-manrope", display: "swap" });
// Заголовочный шрифт в духе древнерусского полуустава (как в прототипе главной).
const monomakh = Monomakh({ weight: "400", subsets: ["latin", "cyrillic"], variable: "--font-monomakh", display: "swap" });

export function generateMetadata(): Metadata {
  // До запуска сайт закрыт от поисковиков; открывается переменной SITE_INDEXABLE=1.
  const indexable = process.env.SITE_INDEXABLE === "1";
  return {
    title: { default: "Царь Гвидон — аренда мобильных бань с доставкой", template: "%s · Царь Гвидон" },
    description: "Баня приедет к вам: бочки, квадро, бани на колёсах, чаны и купели с доставкой по всей России.",
    robots: { index: indexable, follow: indexable },
    icons: { icon: "/icons/icon-192.png", apple: "/icons/apple-touch-icon.png" },
    appleWebApp: { capable: true, title: "Царь Гвидон", statusBarStyle: "black-translucent" },
    ...(process.env.APP_ORIGIN ? { metadataBase: new URL(process.env.APP_ORIGIN) } : {}),
  };
}

export const viewport: Viewport = { themeColor: "#15263b" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Чтение заголовков делает страницы динамическими: каждая получает свой nonce для CSP.
  const nonce = (await headers()).get("x-nonce") ?? "";
  return (
    <html lang="ru" className={`${manrope.variable} ${monomakh.variable}`}>
      <body className="flex min-h-dvh flex-col font-sans antialiased">
        {process.env.DEMO_MODE === "1" && (
          <a href="/demo" className="block bg-gold px-4 py-1 text-center text-sm font-medium text-navy" data-testid="demo-banner">
            Демо-версия: тестовые аккаунты и SMS-коды — здесь
          </a>
        )}
        <CookieConsent metrikaId={process.env.YM_COUNTER_ID ?? ""} nonce={nonce} />
        <HeaderGate>
          <SiteHeader />
        </HeaderGate>
        <div className="flex-1">{children}</div>
        <FooterGate>
          <SiteFooter />
        </FooterGate>
      </body>
    </html>
  );
}
