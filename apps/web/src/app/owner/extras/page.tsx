import type { Metadata } from "next";
import { ExtrasClient } from "./ExtrasClient";

export const metadata: Metadata = { title: "Допы" };

export default function ExtrasPage() {
  return (
    <>
      <h1 className="font-display mb-2 text-3xl text-navy">Платные допы</h1>
      <p className="mb-6 text-ink/70">Предлагаются клиенту ко всем вашим баням при бронировании.</p>
      <ExtrasClient />
    </>
  );
}
