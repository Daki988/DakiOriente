-- Frais de dossier : 25 000 F CFA la première année (décision du 27/12/2026). Ne touche que l'ancien montant de 50 000.
UPDATE "app_settings" SET "value" = jsonb_set("value", '{traitement}', '25000'::jsonb), "updated_at" = now() WHERE "key" = 'accompagnement_tarifs' AND "value"->>'traitement' = '50000';
