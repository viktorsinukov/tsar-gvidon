/**
 * Белый список сетей для админки (задача «2FA и ограничения для админки»).
 * Поддерживает IPv4 и IPv6 в нотации CIDR: "203.0.113.0/24, 2001:db8::/32, 198.51.100.7".
 * Без зависимостей от Node — работает и в middleware.
 */

type Parsed = { v: 4 | 6; bytes: number[] };

function parseV4(ip: string): number[] | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  const out: number[] = [];
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) return null;
    const n = Number(p);
    if (n > 255) return null;
    out.push(n);
  }
  return out;
}

function parseV6(ip: string): number[] | null {
  let s = ip.toLowerCase();
  const zone = s.indexOf("%");
  if (zone !== -1) s = s.slice(0, zone);
  // IPv4-mapped: ::ffff:1.2.3.4
  const lastColon = s.lastIndexOf(":");
  let tail: number[] = [];
  if (s.includes(".")) {
    const v4 = parseV4(s.slice(lastColon + 1));
    if (!v4) return null;
    tail = v4;
    s = s.slice(0, lastColon) + ":0:0";
  }
  const halves = s.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const rest = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const groups = halves.length === 2 ? [...head, ...Array(8 - head.length - rest.length).fill("0"), ...rest] : head;
  if (groups.length !== 8) return null;
  const out: number[] = [];
  for (const g of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
    const n = parseInt(g, 16);
    out.push(n >> 8, n & 255);
  }
  if (tail.length) out.splice(12, 4, ...tail);
  return out;
}

export function parseIp(ip: string): Parsed | null {
  const v4 = parseV4(ip.trim());
  if (v4) return { v: 4, bytes: v4 };
  const v6 = parseV6(ip.trim());
  if (!v6) return null;
  // ::ffff:a.b.c.d считаем IPv4
  if (v6.slice(0, 10).every((b) => b === 0) && v6[10] === 255 && v6[11] === 255) return { v: 4, bytes: v6.slice(12) };
  return { v: 6, bytes: v6 };
}

export interface Cidr {
  v: 4 | 6;
  bytes: number[];
  prefix: number;
}

export function parseCidr(spec: string): Cidr {
  const [ipPart, prefixPart] = spec.trim().split("/");
  const ip = parseIp(ipPart ?? "");
  if (!ip) throw new Error(`invalid network: ${spec}`);
  const max = ip.v === 4 ? 32 : 128;
  const prefix = prefixPart === undefined ? max : Number(prefixPart);
  if (!Number.isInteger(prefix) || prefix < 0 || prefix > max) throw new Error(`invalid prefix: ${spec}`);
  return { ...ip, prefix };
}

/** Сети через запятую, точку с запятой или пробел (yc CLI не пропускает запятые внутри значения переменной). */
export function parseAllowlist(spec: string): Cidr[] {
  return spec.split(/[,;\s]+/).map((s) => s.trim()).filter(Boolean).map(parseCidr);
}

export function ipInCidr(ip: string, net: Cidr): boolean {
  const p = parseIp(ip);
  if (!p || p.v !== net.v) return false;
  let bits = net.prefix;
  for (let i = 0; i < p.bytes.length && bits > 0; i++) {
    const mask = bits >= 8 ? 255 : (255 << (8 - bits)) & 255;
    if (((p.bytes[i] as number) & mask) !== ((net.bytes[i] as number) & mask)) return false;
    bits -= 8;
  }
  return true;
}

export function ipAllowed(ip: string, list: readonly Cidr[]): boolean {
  return list.some((net) => ipInCidr(ip, net));
}
