-- ЮKassa: сертификат создан, но ещё не оплачен
ALTER TYPE "CertificateStatus" ADD VALUE IF NOT EXISTS 'awaiting_payment' BEFORE 'scheduled';
