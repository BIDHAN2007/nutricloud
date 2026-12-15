-- V2.4 corrective migration: create ordering tables missing from the init migration.
-- Fresh installs via `prisma migrate deploy` were left without MenuItem / PatientOrder /
-- PatientOrderItem (schema drift during V2.3 dev: tables existed only via db push).
-- IF NOT EXISTS guards make this safe on V2.3 databases that already have the tables.

-- 1) MenuItem ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS "MenuItem" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "hospitalId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "dietType" TEXT NOT NULL DEFAULT 'NORMAL',
    "priceInr" DECIMAL(8,2) NOT NULL,
    "caloriesKcal" INTEGER NOT NULL,
    "proteinG" DOUBLE PRECISION NOT NULL,
    "carbsG" DOUBLE PRECISION NOT NULL,
    "fatG" DOUBLE PRECISION NOT NULL,
    "fiberG" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "sodiumMg" INTEGER NOT NULL DEFAULT 0,
    "allergens" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "tags" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "imageUrl" TEXT,
    "isAvailable" BOOLEAN NOT NULL DEFAULT true,
    "prepMinutes" INTEGER NOT NULL DEFAULT 20,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MenuItem_pkey" PRIMARY KEY ("id")
);

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'MenuItem_hospitalId_fkey') THEN
        ALTER TABLE "MenuItem" ADD CONSTRAINT "MenuItem_hospitalId_fkey"
            FOREIGN KEY ("hospitalId") REFERENCES "Hospital"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS "MenuItem_hospitalId_isAvailable_idx" ON "MenuItem"("hospitalId", "isAvailable");
CREATE INDEX IF NOT EXISTS "MenuItem_hospitalId_dietType_idx" ON "MenuItem"("hospitalId", "dietType");
CREATE UNIQUE INDEX IF NOT EXISTS "MenuItem_hospitalId_name_key" ON "MenuItem"("hospitalId", "name");

-- 2) PatientOrder --------------------------------------------------------
CREATE TABLE IF NOT EXISTS "PatientOrder" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "hospitalId" UUID NOT NULL,
    "patientId" UUID NOT NULL,
    "admissionId" UUID,
    "placedById" UUID,
    "status" TEXT NOT NULL DEFAULT 'PLACED',
    "paymentMethod" TEXT NOT NULL DEFAULT 'UPI',
    "paymentStatus" TEXT NOT NULL DEFAULT 'PENDING',
    "itemTotalInr" DECIMAL(10,2) NOT NULL,
    "deliveryInr" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "taxInr" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "grandTotalInr" DECIMAL(10,2) NOT NULL,
    "wardRoom" TEXT,
    "bedNumber" TEXT,
    "notes" TEXT,
    "placedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "readyAt" TIMESTAMP(3),
    "servedAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PatientOrder_pkey" PRIMARY KEY ("id")
);

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'PatientOrder_hospitalId_fkey') THEN
        ALTER TABLE "PatientOrder" ADD CONSTRAINT "PatientOrder_hospitalId_fkey"
            FOREIGN KEY ("hospitalId") REFERENCES "Hospital"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'PatientOrder_patientId_fkey') THEN
        ALTER TABLE "PatientOrder" ADD CONSTRAINT "PatientOrder_patientId_fkey"
            FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'PatientOrder_admissionId_fkey') THEN
        ALTER TABLE "PatientOrder" ADD CONSTRAINT "PatientOrder_admissionId_fkey"
            FOREIGN KEY ("admissionId") REFERENCES "Admission"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'PatientOrder_placedById_fkey') THEN
        ALTER TABLE "PatientOrder" ADD CONSTRAINT "PatientOrder_placedById_fkey"
            FOREIGN KEY ("placedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS "PatientOrder_hospitalId_status_idx" ON "PatientOrder"("hospitalId", "status");
CREATE INDEX IF NOT EXISTS "PatientOrder_hospitalId_placedAt_idx" ON "PatientOrder"("hospitalId", "placedAt");
CREATE INDEX IF NOT EXISTS "PatientOrder_patientId_idx" ON "PatientOrder"("patientId");

-- 3) PatientOrderItem ------------------------------------------------------
CREATE TABLE IF NOT EXISTS "PatientOrderItem" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "orderId" UUID NOT NULL,
    "menuItemId" UUID,
    "nameSnapshot" TEXT NOT NULL,
    "unitPriceInr" DECIMAL(8,2) NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "lineTotalInr" DECIMAL(10,2) NOT NULL,
    "caloriesKcal" INTEGER NOT NULL DEFAULT 0,
    "proteinG" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "carbsG" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "fatG" DOUBLE PRECISION NOT NULL DEFAULT 0,

    CONSTRAINT "PatientOrderItem_pkey" PRIMARY KEY ("id")
);

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'PatientOrderItem_orderId_fkey') THEN
        ALTER TABLE "PatientOrderItem" ADD CONSTRAINT "PatientOrderItem_orderId_fkey"
            FOREIGN KEY ("orderId") REFERENCES "PatientOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'PatientOrderItem_menuItemId_fkey') THEN
        ALTER TABLE "PatientOrderItem" ADD CONSTRAINT "PatientOrderItem_menuItemId_fkey"
            FOREIGN KEY ("menuItemId") REFERENCES "MenuItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS "PatientOrderItem_orderId_idx" ON "PatientOrderItem"("orderId");
