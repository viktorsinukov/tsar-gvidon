import type { Metadata, Viewport } from "next";
import { Manrope } from "next/font/google";
import { headers } from "next/headers";
import "./globals.css";

const manrope = Manrope({ subsets: ["latin", "cyrillic"], variable: "--font-manrope", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Царь Гвидон — аренда мобильных бань с доставкой", template: "%s · Царь Гвидон" },
  description: "Баня приедет к вам: бочки, квадро, бани на колёсах, чаны и купели с доставкой по всей России.",
  robots: { index: false, follow: false }, // до запуска сайт закрыт от поисковиков
};

export const viewport: Viewport = { themeColor: "#15263b" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Чтение заголовков делает страницы динамическими: каждая получает свой nonce для CSP.
  await headers();
  return (
    <html lang="ru" className={manrope.variable}>
      <body className="min-h-dvh font-sans antialiased">{children}</body>
    </html>
  );
}
