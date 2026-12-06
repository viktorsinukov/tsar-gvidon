/**
 * VIN транспорта водителя (ТЗ 7): 17 символов, латиница и цифры без I, O, Q.
 * Контрольную цифру (9-я позиция) не требуем: у многих европейских и российских
 * машин она не используется.
 */
const VIN_RE = /^[A-HJ-NPR-Z0-9]{17}$/;

export function normalizeVin(input: string): string {
  return input.replace(/[\s-]/g, "").toUpperCase();
}

export function isValidVin(input: string): boolean {
  return VIN_RE.test(normalizeVin(input));
}
