-- Новые системные роли сотрудников
ALTER TYPE "StaffRole" ADD VALUE IF NOT EXISTS 'sales';
ALTER TYPE "StaffRole" ADD VALUE IF NOT EXISTS 'call_center';
ALTER TYPE "StaffRole" ADD VALUE IF NOT EXISTS 'analyst';
ALTER TYPE "StaffRole" ADD VALUE IF NOT EXISTS 'marketing';
ALTER TYPE "StaffRole" ADD VALUE IF NOT EXISTS 'privacy';

-- Свои роли из галочек
CREATE TABLE "staff_custom_roles" (
  "id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "permissions" TEXT[],
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "staff_custom_roles_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "staff_custom_roles_name_key" ON "staff_custom_roles"("name");

CREATE TABLE "staff_custom_role_members" (
  "user_id" UUID NOT NULL,
  "role_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "staff_custom_role_members_pkey" PRIMARY KEY ("user_id", "role_id")
);
ALTER TABLE "staff_custom_role_members" ADD CONSTRAINT "staff_custom_role_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "staff_custom_role_members" ADD CONSTRAINT "staff_custom_role_members_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "staff_custom_roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
