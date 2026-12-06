import type { Metadata } from "next";
import Link from "next/link";
import { QrMaterials } from "@/components/referral/QrMaterials";
import { requireDriver } from "@/server/drivers";
import { referralAssets } from "@/server/referral";

export const metadata: Metadata = { title: "QR-материалы" };

export default async function DriverQrPrint() {
  const d = await requireDriver();
  if (!d) return null;
  const a = await referralAssets(d.session.userId);
  return (
    <>
      <Link href="/driver/referral" className="text-sm text-navy underline print:hidden">
        ← Пригласить
      </Link>
      <h1 className="font-display mb-6 mt-2 text-3xl text-navy print:hidden">QR-материалы</h1>
      <QrMaterials url={a.url} qrSvg={a.qrSvg} qrPng={a.qrPng} partner />
    </>
  );
}
