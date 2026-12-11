// Lieux des rendez-vous en présentiel avec un conseiller d'orientation, réglés par l'administrateur
// (/admin/lieux-rendez-vous). Le présentiel n'est proposé aux élèves que si au moins un lieu est actif.
import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "../db";
import { audit } from "../lib/audit";
import { forbidden } from "../lib/errors";

type User = typeof schema.users.$inferSelect;
export type Lieu = { id: string; nom: string; adresse: string; ville: string; horaires: string; consignes: string; actif: boolean };
const CLE = "rendez_vous_lieux";

export async function tousLesLieux(): Promise<Lieu[]> {
  const [row] = await db.select().from(schema.appSettings).where(eq(schema.appSettings.key, CLE));
  const v = (row?.value ?? {}) as { lieux?: Lieu[] };
  return Array.isArray(v.lieux) ? v.lieux : [];
}

/** Lieux proposés aux élèves, étudiants et parents (actifs seulement). */
export async function lieuxActifs() {
  return (await tousLesLieux()).filter((l) => l.actif).map(({ actif: _, ...l }) => l);
}

const texte = (max: number) => z.string().trim().max(max);
export const lieuxSchema = z.object({
  lieux: z.array(z.object({
    id: z.string().trim().max(40).optional(),
    nom: texte(120).min(2, "Nom du lieu trop court."),
    adresse: texte(300).min(5, "Adresse trop courte."),
    ville: texte(80).min(2, "Ville manquante."),
    horaires: texte(300).default(""),
    consignes: texte(800).default(""),
    actif: z.boolean().default(true),
  })).max(20),
});

export async function enregistrerLieux(admin: User, raw: unknown) {
  if (admin.role !== "admin") throw forbidden();
  const i = lieuxSchema.parse(raw);
  const lieux: Lieu[] = i.lieux.map((l) => ({ ...l, id: l.id || randomBytes(6).toString("hex") }));
  const value = { lieux };
  await db.insert(schema.appSettings).values({ key: CLE, value, updatedBy: admin.id }).onConflictDoUpdate({ target: schema.appSettings.key, set: { value, updatedBy: admin.id, updatedAt: new Date() } });
  await audit(admin.id, "lieux_rendez_vous", "settings", CLE, { lieux: lieux.length, actifs: lieux.filter((l) => l.actif).length });
  return lieux;
}

/** Une ligne lisible : « Bureau Navigoal, quartier Glass, Libreville ». */
export const lieuTexte = (l: { nom: string; adresse: string; ville: string }) => [l.nom, l.adresse, l.ville].filter(Boolean).join(", ");
