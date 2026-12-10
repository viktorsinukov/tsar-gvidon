/**
 * Согласия при регистрации. С 01.09.2025 согласие на обработку персональных данных
 * оформляется отдельно от иных документов (ч. 1 ст. 9 152-ФЗ в ред. 156-ФЗ от 24.06.2025),
 * поэтому при первом входе две галочки: условия сервиса и отдельное согласие на обработку ПДн.
 */
export type SignupConsent = "terms" | "personal_data";

export function missingSignupConsents(input: { isNew: boolean; terms: boolean; personalData: boolean }): SignupConsent[] {
  if (!input.isNew) return [];
  const missing: SignupConsent[] = [];
  if (!input.terms) missing.push("terms");
  if (!input.personalData) missing.push("personal_data");
  return missing;
}
