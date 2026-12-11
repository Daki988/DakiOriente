ALTER TABLE "establishments" ALTER COLUMN "assisted" SET DEFAULT true;
--> statement-breakpoint
-- Toutes les écoles passent en mode accompagné (décision du 11/12/2026)
UPDATE "establishments" SET "assisted" = true WHERE "assisted" = false;
