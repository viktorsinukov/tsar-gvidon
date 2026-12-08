/**
 * Иллюстрации бань для демо-данных: вместо «демо-фото N» на градиенте — сцена с баней нужного типа
 * (бочка, квадро, баня на колёсах, чан) на фоне леса. Три ракурса на баню: летний день, закат, зима.
 * Никакого текста на картинке — карточка выглядит как настоящая, а не как заглушка.
 */
export type ArtType = "barrel" | "quadro" | "on_wheels" | "hot_tub";

const SCENES = [
  { sky: ["#8fbcd6", "#e4efe9"], hill: "#6f8f6a", hill2: "#58775a", ground: ["#7fa25a", "#5f8442"], fir: "#2f4f34", light: "#fff6d8", snow: false, sun: "#fff3c4" },
  { sky: ["#e58f5a", "#f6dcb4"], hill: "#7a6a5a", hill2: "#5d5148", ground: ["#7a8a4a", "#556638"], fir: "#2a3a2c", light: "#ffd9a0", snow: false, sun: "#ffe0a8" },
  { sky: ["#b9c9da", "#eef2f6"], hill: "#c8d3dd", hill2: "#aebdcb", ground: ["#f4f7fa", "#dfe7ee"], fir: "#2e4a3e", light: "#ffffff", snow: true, sun: "#ffffff" },
] as const;

function firs(color: string, snow: boolean, seed: number, y: number, n: number, scale: number): string {
  let out = "";
  for (let i = 0; i < n; i++) {
    const x = ((i * 137 + seed * 71) % 1400) - 60;
    const h = (120 + ((i * 53 + seed * 31) % 90)) * scale;
    const w = h * 0.42;
    out += `<path d="M${x} ${y - h} L${x + w / 2} ${y} L${x - w / 2} ${y} Z" fill="${color}"/>`;
    if (snow) out += `<path d="M${x} ${y - h} L${x + w * 0.16} ${y - h * 0.62} L${x - w * 0.16} ${y - h * 0.62} Z" fill="#ffffff" opacity=".85"/>`;
  }
  return out;
}

function steam(x: number, y: number, light: string): string {
  return [0, 1, 2]
    .map((i) => `<circle cx="${x + i * 14 - 10}" cy="${y - i * 46}" r="${18 + i * 9}" fill="${light}" opacity="${0.55 - i * 0.14}"/>`)
    .join("");
}

const WOOD = "#b98049";
const WOOD_D = "#8a5a2f";
const WOOD_L = "#d7a46b";

function barrel(cx: number, gy: number, light: string): string {
  const w = 560, h = 300, x = cx - w / 2, y = gy - h - 40;
  const staves = Array.from({ length: 9 }, (_, i) => `<line x1="${x + 50 + i * 55}" y1="${y + 8}" x2="${x + 50 + i * 55}" y2="${y + h - 8}" stroke="${WOOD_D}" stroke-width="3" opacity=".55"/>`).join("");
  return `
  <ellipse cx="${cx}" cy="${gy - 18}" rx="${w / 2 + 40}" ry="26" fill="#000" opacity=".18"/>
  <rect x="${x + 40}" y="${gy - 60}" width="40" height="40" fill="${WOOD_D}"/><rect x="${x + w - 80}" y="${gy - 60}" width="40" height="40" fill="${WOOD_D}"/>
  <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${h / 2}" fill="${WOOD}"/>
  ${staves}
  <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${h / 2}" fill="none" stroke="${WOOD_D}" stroke-width="6"/>
  <rect x="${x + 110}" y="${y - 6}" width="14" height="${h + 12}" rx="4" fill="#3d3a38"/><rect x="${x + w - 124}" y="${y - 6}" width="14" height="${h + 12}" rx="4" fill="#3d3a38"/>
  <ellipse cx="${x + w - 30}" cy="${y + h / 2}" rx="${h * 0.22}" ry="${h / 2 - 4}" fill="${WOOD_L}" stroke="${WOOD_D}" stroke-width="5"/>
  <rect x="${x + w - 52}" y="${y + 70}" width="44" height="${h - 120}" rx="20" fill="${WOOD_D}"/>
  <circle cx="${x + w - 16}" cy="${y + h / 2 + 10}" r="5" fill="#e8c27a"/>
  <rect x="${x + 150}" y="${y - 90}" width="22" height="100" fill="#4a4644"/><rect x="${x + 144}" y="${y - 100}" width="34" height="14" fill="#3a3634"/>
  ${steam(x + 161, y - 130, light)}`;
}

function cabin(cx: number, gy: number, light: string, wheels: boolean): string {
  const w = 520, h = 290, x = cx - w / 2, y = gy - h - (wheels ? 80 : 30);
  const planks = Array.from({ length: 8 }, (_, i) => `<line x1="${x + 6}" y1="${y + 34 + i * 34}" x2="${x + w - 6}" y2="${y + 34 + i * 34}" stroke="${WOOD_D}" stroke-width="3" opacity=".5"/>`).join("");
  const base = wheels
    ? `<rect x="${x - 10}" y="${y + h}" width="${w + 20}" height="22" fill="#3d3a38"/>
       <line x1="${x - 10}" y1="${y + h + 12}" x2="${x - 120}" y2="${y + h + 40}" stroke="#3d3a38" stroke-width="10"/>
       <circle cx="${cx - 60}" cy="${y + h + 52}" r="40" fill="#262422"/><circle cx="${cx - 60}" cy="${y + h + 52}" r="16" fill="#8e8a86"/>
       <circle cx="${cx + 50}" cy="${y + h + 52}" r="40" fill="#262422"/><circle cx="${cx + 50}" cy="${y + h + 52}" r="16" fill="#8e8a86"/>`
    : `<rect x="${x + 20}" y="${y + h}" width="${w - 40}" height="24" fill="${WOOD_D}"/>`;
  return `
  <ellipse cx="${cx}" cy="${gy - 14}" rx="${w / 2 + 50}" ry="24" fill="#000" opacity=".18"/>
  ${base}
  <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="56" fill="${WOOD}"/>
  ${planks}
  <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="56" fill="none" stroke="${WOOD_D}" stroke-width="6"/>
  <rect x="${x + 60}" y="${y + 70}" width="190" height="120" rx="14" fill="#2b3f52" stroke="${WOOD_D}" stroke-width="6"/>
  <rect x="${x + 72}" y="${y + 82}" width="80" height="96" rx="8" fill="${light}" opacity=".35"/>
  <rect x="${x + w - 150}" y="${y + 60}" width="96" height="${h - 60}" rx="14" fill="${WOOD_D}"/>
  <circle cx="${x + w - 70}" cy="${y + h / 2 + 30}" r="6" fill="#e8c27a"/>
  <rect x="${x + 300}" y="${y - 90}" width="22" height="100" fill="#4a4644"/><rect x="${x + 294}" y="${y - 100}" width="34" height="14" fill="#3a3634"/>
  ${steam(x + 311, y - 130, light)}`;
}

function tub(cx: number, gy: number, light: string): string {
  const rx = 260, ry = 70, top = gy - 230;
  const staves = Array.from({ length: 11 }, (_, i) => `<line x1="${cx - rx + 30 + i * 46}" y1="${top + 20}" x2="${cx - rx + 40 + i * 44}" y2="${gy - 50}" stroke="${WOOD_D}" stroke-width="3" opacity=".55"/>`).join("");
  return `
  <ellipse cx="${cx}" cy="${gy - 30}" rx="${rx + 50}" ry="30" fill="#000" opacity=".18"/>
  <path d="M${cx - rx} ${top} L${cx - rx + 20} ${gy - 50} Q${cx} ${gy - 10} ${cx + rx - 20} ${gy - 50} L${cx + rx} ${top} Z" fill="${WOOD}"/>
  ${staves}
  <rect x="${cx - rx + 6}" y="${top + 50}" width="${rx * 2 - 12}" height="12" fill="#3d3a38"/><rect x="${cx - rx + 14}" y="${top + 130}" width="${rx * 2 - 28}" height="12" fill="#3d3a38"/>
  <ellipse cx="${cx}" cy="${top}" rx="${rx}" ry="${ry}" fill="${WOOD_D}"/>
  <ellipse cx="${cx}" cy="${top + 4}" rx="${rx - 22}" ry="${ry - 18}" fill="#3f8fa6"/>
  <ellipse cx="${cx - 40}" cy="${top - 4}" rx="${rx - 120}" ry="${ry - 48}" fill="#8fd0de" opacity=".55"/>
  <rect x="${cx + rx - 10}" y="${top - 30}" width="90" height="140" rx="10" fill="#3d3a38"/>
  <rect x="${cx + rx + 24}" y="${top - 150}" width="22" height="130" fill="#4a4644"/>
  ${steam(cx - 60, top - 40, light)}${steam(cx + rx + 35, top - 180, light)}`;
}

/** SVG 1280×853 для бани типа `type`, ракурс `n` (1…3). */
export function bathArt(type: ArtType, n: number): string {
  const s = SCENES[(n - 1) % SCENES.length]!;
  const gy = 690;
  const cx = n === 2 ? 700 : n === 3 ? 580 : 640;
  const body = type === "barrel" ? barrel(cx, gy, s.light) : type === "hot_tub" ? tub(cx, gy, s.light) : cabin(cx, gy, s.light, type === "on_wheels");
  const flakes = s.snow ? Array.from({ length: 70 }, (_, i) => `<circle cx="${(i * 197) % 1280}" cy="${(i * 113) % 640}" r="${2 + (i % 3)}" fill="#fff" opacity=".8"/>`).join("") : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="853" viewBox="0 0 1280 853">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${s.sky[0]}"/><stop offset="1" stop-color="${s.sky[1]}"/></linearGradient>
    <linearGradient id="gr" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${s.ground[0]}"/><stop offset="1" stop-color="${s.ground[1]}"/></linearGradient>
  </defs>
  <rect width="1280" height="853" fill="url(#sky)"/>
  <circle cx="${n === 2 ? 300 : 1040}" cy="${n === 2 ? 420 : 150}" r="70" fill="${s.sun}" opacity=".9"/>
  <path d="M0 520 Q240 420 520 500 T1280 470 V853 H0 Z" fill="${s.hill}"/>
  ${firs(s.hill2, s.snow, n, 560, 22, 0.7)}
  ${firs(s.fir, s.snow, n + 5, 620, 16, 1)}
  <path d="M0 600 Q400 570 760 600 T1280 590 V853 H0 Z" fill="url(#gr)"/>
  ${body}
  ${flakes}
</svg>`;
}
