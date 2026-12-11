/**
 * Значения по умолчанию для настроек платформы (ТЗ, разделы 4, 9, 10, 15).
 * В рабочей системе они читаются из таблицы настроек админки; здесь — умолчания
 * и типы, чтобы правила расчёта не зависели от базы и тестировались отдельно.
 * Все суммы — в копейках, все проценты — в базисных пунктах.
 */
import type { BasisPoints, Kopecks } from "./money/money";

export type OwnerTariff = "brand" | "priority" | "start";

export interface PlatformSettings {
  tariffs: Record<OwnerTariff, { commissionBp: BasisPoints; monthlyFee: Kopecks; searchLevel: 1 | 2 | 3 }>;
  driverCommissionBp: BasisPoints;
  /** С доставки — всегда, кто бы ни вёз: водитель портала (из его суммы) или сам владелец (из его выплаты). */
  deliveryCommissionBp: BasisPoints;
  batherCommissionBp: BasisPoints;
  cancellation: {
    /** Границы в часах до доставки. */
    freeBeforeHours: number;
    lateBeforeHours: number;
    /** Удержание от суммы заказа и доля владельца в удержании. */
    midRetainBp: BasisPoints;
    lateRetainBp: BasisPoints;
    ownerShareOfRetainBp: BasisPoints;
  };
  penalties: {
    ownerBreachBp: BasisPoints;
    driverNoShow: Kopecks;
    driverBlockAfterNoShows: number;
  };
  timers: {
    ownerConfirmMinutes: number;
    batherOffersMinutes: number;
    phonesOpenBeforeHours: number;
    actWithoutClientAcceptHours: number;
    payoutPeriodDays: number;
    healthDataRetentionDays: number;
  };
  /** Приглашение (с 11.12.2026): 1 000 ₽ только пригласившему, после первого завершённого заказа приглашённого. */
  referral: {
    inviterReward: Kopecks;
    attributionDays: number;
  };
  /** Рекламная ссылка /a/<code>: клиенту 1 000 ₽ при регистрации, если его никто не пригласил. */
  ads: {
    welcomeBonus: Kopecks;
    attributionDays: number;
  };
  /** Согласие на рекламу (акции и напоминания): бонус один раз на человека, тратится на следующий заказ. */
  marketing: {
    consentBonus: Kopecks;
  };
  certificate: {
    recommended: Kopecks;
    warnBelow: Kopecks;
    validityMonths: number;
  };
  auth: {
    otpTtlSeconds: number;
    otpMaxAttempts: number;
    otpResendCooldownSeconds: number;
    otpMaxPerPhonePerHour: number;
    otpMaxPerIpPerHour: number;
    sessionTtlDays: number;
  };
}

export const DEFAULT_SETTINGS: PlatformSettings = {
  tariffs: {
    brand: { commissionBp: 700, monthlyFee: 0, searchLevel: 1 },
    priority: { commissionBp: 1_000, monthlyFee: 500_000, searchLevel: 2 },
    start: { commissionBp: 1_500, monthlyFee: 0, searchLevel: 3 },
  },
  driverCommissionBp: 1_000,
  deliveryCommissionBp: 1_000,
  batherCommissionBp: 1_000,
  cancellation: {
    freeBeforeHours: 12,
    lateBeforeHours: 3,
    midRetainBp: 1_500,
    lateRetainBp: 3_000,
    ownerShareOfRetainBp: 5_000,
  },
  penalties: {
    ownerBreachBp: 1_500,
    driverNoShow: 500_000,
    driverBlockAfterNoShows: 2,
  },
  timers: {
    ownerConfirmMinutes: 10,
    batherOffersMinutes: 30,
    phonesOpenBeforeHours: 3,
    actWithoutClientAcceptHours: 24,
    payoutPeriodDays: 14,
    healthDataRetentionDays: 30,
  },
  referral: {
    inviterReward: 100_000,
    attributionDays: 30,
  },
  ads: {
    welcomeBonus: 100_000,
    attributionDays: 30,
  },
  marketing: {
    consentBonus: 30_000,
  },
  certificate: {
    recommended: 1_000_000,
    warnBelow: 1_000_000,
    validityMonths: 12,
  },
  auth: {
    otpTtlSeconds: 5 * 60,
    otpMaxAttempts: 5,
    otpResendCooldownSeconds: 60,
    otpMaxPerPhonePerHour: 5,
    otpMaxPerIpPerHour: 20,
    sessionTtlDays: 30,
  },
};
