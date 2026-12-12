CREATE TABLE "listes_voeux" (
	"eleve_id" text NOT NULL,
	"annee" text NOT NULL,
	"cloturee_le" timestamp with time zone,
	"rouverte_le" timestamp with time zone,
	"rouverte_par" text,
	CONSTRAINT "listes_voeux_eleve_id_annee_pk" PRIMARY KEY("eleve_id","annee")
);
--> statement-breakpoint
ALTER TABLE "applications" ADD COLUMN "choisie_le" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "applications" ADD COLUMN "attestation" jsonb;--> statement-breakpoint
ALTER TABLE "listes_voeux" ADD CONSTRAINT "listes_voeux_eleve_id_users_id_fk" FOREIGN KEY ("eleve_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "listes_voeux" ADD CONSTRAINT "listes_voeux_rouverte_par_users_id_fk" FOREIGN KEY ("rouverte_par") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;