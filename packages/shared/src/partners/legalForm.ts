export const LEGAL_FORMS = {
  individual: "Физлицо",
  self_employed: "Самозанятый",
  sole_proprietor: "ИП",
  llc: "ООО",
} as const;

export type LegalFormCode = keyof typeof LEGAL_FORMS;
