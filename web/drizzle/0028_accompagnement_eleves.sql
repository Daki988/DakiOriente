ALTER TYPE "public"."application_status" ADD VALUE 'verification_navigoal' BEFORE 'soumise';--> statement-breakpoint
ALTER TYPE "public"."application_status" ADD VALUE 'paiement_requis' BEFORE 'soumise';--> statement-breakpoint
ALTER TYPE "public"."appointment_status" ADD VALUE 'paiement_requis' BEFORE 'demande';--> statement-breakpoint
ALTER TYPE "public"."payment_kind" ADD VALUE 'accompagnement';--> statement-breakpoint
ALTER TYPE "public"."payment_kind" ADD VALUE 'rdv_conseiller';--> statement-breakpoint
CREATE TABLE "accompagnements" (
	"id" text PRIMARY KEY NOT NULL,
	"eleve_id" text NOT NULL,
	"payeur_id" text,
	"formule" text NOT NULL,
	"montant" integer NOT NULL,
	"prix" integer NOT NULL,
	"devise" text DEFAULT 'XAF' NOT NULL,
	"statut" text DEFAULT 'en_attente' NOT NULL,
	"payment_reference" text,
	"active_le" timestamp with time zone,
	"expire_le" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "applications" ADD COLUMN "transmise_le" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "appointments" ADD COLUMN "prix" integer;--> statement-breakpoint
ALTER TABLE "appointments" ADD COLUMN "devise" text;--> statement-breakpoint
ALTER TABLE "appointments" ADD COLUMN "inclus_pack" text;--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "motif_retour" text;--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "retourne_le" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "retourne_par" text;--> statement-breakpoint
ALTER TABLE "accompagnements" ADD CONSTRAINT "accompagnements_eleve_id_users_id_fk" FOREIGN KEY ("eleve_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "accompagnements" ADD CONSTRAINT "accompagnements_payeur_id_users_id_fk" FOREIGN KEY ("payeur_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "accompagnements_eleve_idx" ON "accompagnements" USING btree ("eleve_id");--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_retourne_par_users_id_fk" FOREIGN KEY ("retourne_par") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
-- Candidatures déjà envoyées avant le 12/12/2026 : déjà visibles des écoles, considérées comme transmises.
UPDATE "applications" SET "transmise_le" = coalesce("submitted_at", "created_at") WHERE "status" <> 'brouillon';
