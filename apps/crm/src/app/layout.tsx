import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = { title: { default: "CRM · Царь Гвидон", template: "%s · CRM Гвидон" }, robots: { index: false, follow: false } };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru">
      <body>{children}</body>
    </html>
  );
}
