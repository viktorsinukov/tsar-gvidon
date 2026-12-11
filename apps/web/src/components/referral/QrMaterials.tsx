"use client";

import { useState } from "react";

type Kind = "sign" | "cards" | "sticker" | "story";

const KINDS: { kind: Kind; title: string; hint: string }[] = [
  { kind: "sign", title: "Табличка в баню (А5)", hint: "Распечатайте и повесьте в предбаннике" },
  { kind: "cards", title: "Визитки 90×50 мм", hint: "10 штук на листе А4 — отдавайте гостям" },
  { kind: "sticker", title: "Наклейка на машину или прицеп", hint: "Квадрат 20×20 см" },
  { kind: "story", title: "Картинка для сторис", hint: "1080×1920, PNG — для ВКонтакте и Telegram" },
];

/* eslint-disable @next/next/no-img-element -- QR приходит data:-картинкой с сервера */

/** Печатные материалы с QR: выбрать макет → «Распечатать» или «Скачать PNG». Печатается только выбранный макет. */
export function QrMaterials({ url, qrSvg, qrPng, partner }: { url: string; qrSvg: string; qrPng: string; partner: boolean }) {
  const [kind, setKind] = useState<Kind>("sign");
  const short = url.replace(/^https?:\/\//, "");
  // С 11.12.2026 приглашённому бонуса нет — на материалах не обещаем скидку
  const offer = "Мобильные бани с доставкой — закажите онлайн";

  async function downloadStory() {
    const c = document.createElement("canvas");
    c.width = 1080;
    c.height = 1920;
    const g = c.getContext("2d");
    if (!g) return;
    g.fillStyle = "#15263b";
    g.fillRect(0, 0, 1080, 1920);
    g.fillStyle = "#c9962f";
    g.textAlign = "center";
    g.font = "600 44px Georgia, serif";
    g.fillText("ЦАРЬ ГВИДОН", 540, 220);
    g.fillStyle = "#ffffff";
    g.font = "700 96px Georgia, serif";
    g.fillText("Баня приедет", 540, 420);
    g.fillText("к вам", 540, 530);
    g.font = "400 48px system-ui, sans-serif";
    g.fillStyle = "rgba(255,255,255,0.85)";
    g.fillText(offer, 540, 650);
    const img = new Image();
    img.src = qrPng;
    await img.decode();
    g.fillStyle = "#ffffff";
    g.fillRect(240, 760, 600, 600);
    g.drawImage(img, 270, 790, 540, 540);
    g.fillStyle = "#ffffff";
    g.font = "500 40px system-ui, sans-serif";
    g.fillText("Наведите камеру на код", 540, 1460);
    g.fillStyle = "#c9962f";
    g.font = "500 36px system-ui, sans-serif";
    g.fillText(short, 540, 1530);
    const a = document.createElement("a");
    a.href = c.toDataURL("image/png");
    a.download = "tsar-gvidon-story.png";
    a.click();
  }

  return (
    <div className="flex flex-col gap-6" data-testid="qr-materials">
      <style>{`@media print { body * { visibility: hidden; } .print-area, .print-area * { visibility: visible; } .print-area { position: absolute; left: 0; top: 0; } @page { margin: 8mm; } }`}</style>
      <div className="flex flex-wrap gap-2 print:hidden">
        {KINDS.map((k) => (
          <button key={k.kind} type="button" onClick={() => setKind(k.kind)} className={`btn rounded-full border px-4 text-sm ${kind === k.kind ? "border-navy bg-navy text-paper" : "border-navy/20"}`} data-testid={`qr-${k.kind}`}>
            {k.title}
          </button>
        ))}
      </div>
      <p className="text-sm text-ink/70 print:hidden">{KINDS.find((k) => k.kind === kind)?.hint}</p>
      <div className="flex gap-3 print:hidden">
        {kind === "story" ? (
          <button type="button" onClick={() => void downloadStory()} className="btn inline-flex items-center rounded-full bg-navy px-5 text-paper">
            Скачать PNG
          </button>
        ) : (
          <button type="button" onClick={() => window.print()} className="btn inline-flex items-center rounded-full bg-navy px-5 text-paper">
            Распечатать
          </button>
        )}
      </div>

      {/* На узком экране макет прокручивается внутри рамки; при печати — как есть */}
      <div className="overflow-x-auto print:overflow-visible">
      <div className="print-area" data-testid="qr-preview">
        {kind === "sign" && (
          <div className="flex flex-col items-center justify-between rounded-lg border border-navy/20 bg-white p-8 text-center" style={{ width: "148mm", height: "210mm" }}>
            <p className="text-sm uppercase tracking-[0.3em] text-gold">Царь Гвидон</p>
            <div>
              <p className="font-display text-4xl leading-tight text-navy">Понравилась баня?</p>
              <p className="mt-3 text-lg text-ink/80">Закажите её снова или посоветуйте друзьям — по этому QR.</p>
            </div>
            <img src={qrSvg} alt="QR-код" style={{ width: "80mm", height: "80mm" }} />
            <div>
              <p className="text-base text-navy">Наведите камеру телефона на код</p>
              <p className="mt-1 font-mono text-sm text-ink/70">{short}</p>
            </div>
          </div>
        )}
        {kind === "cards" && (
          <div className="grid grid-cols-2 gap-0" style={{ width: "180mm" }}>
            {Array.from({ length: 10 }, (_, i) => (
              <div key={i} className="flex items-center gap-3 border border-dashed border-navy/30 bg-white p-3" style={{ width: "90mm", height: "50mm" }} data-testid="qr-card">
                <img src={qrSvg} alt="QR-код" style={{ width: "38mm", height: "38mm" }} />
                <div className="flex flex-col gap-1">
                  <p className="text-[9pt] uppercase tracking-[0.2em] text-gold">Царь Гвидон</p>
                  <p className="font-display text-[13pt] leading-tight text-navy">Баня приедет к вам</p>
                  <p className="text-[8pt] leading-snug text-ink/80">{offer}</p>
                  <p className="font-mono text-[7pt] text-ink/70">{short}</p>
                </div>
              </div>
            ))}
          </div>
        )}
        {kind === "sticker" && (
          <div className="flex flex-col items-center justify-center gap-3 rounded-[12mm] bg-navy p-6 text-center text-paper" style={{ width: "200mm", height: "200mm" }}>
            <p className="text-lg uppercase tracking-[0.3em] text-gold">Царь Гвидон</p>
            <p className="font-display text-5xl leading-tight">Баня приедет к вам</p>
            <div className="rounded-xl bg-white p-3">
              <img src={qrSvg} alt="QR-код" style={{ width: "90mm", height: "90mm" }} />
            </div>
            <p className="text-xl">{partner ? "Аренда мобильных бань с доставкой" : offer}</p>
          </div>
        )}
        {kind === "story" && (
          <div className="flex flex-col items-center justify-between rounded-2xl bg-navy p-6 text-center text-paper" style={{ width: "270px", height: "480px" }}>
            <p className="text-xs uppercase tracking-[0.3em] text-gold">Царь Гвидон</p>
            <p className="font-display text-3xl leading-tight">Баня приедет к вам</p>
            <p className="text-xs text-paper/85">{offer}</p>
            <div className="rounded-lg bg-white p-2">
              <img src={qrPng} alt="QR-код" className="size-36" />
            </div>
            <p className="font-mono text-[11px] text-gold">{short}</p>
          </div>
        )}
      </div>
      </div>
    </div>
  );
}
