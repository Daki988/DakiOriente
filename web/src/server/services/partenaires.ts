// Partenaires de NaviTravel (décembre 2026) : assurance santé (ex. OGAR, SUNU), agence de voyages, réseau de guides
// qui accueillent les étudiants à leur arrivée. Saisis par l'administrateur (/admin/partenaires, table app_settings,
// clé « partenaires_navitravel »). Rien n'est montré au public tant qu'un partenaire n'est pas actif ET « affiché » :
// un nom ou un logo ne se publie qu'une fois l'accord signé. Les guides ne sont jamais nommés publiquement :
// seules leurs villes apparaissent.
import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "../db";
import { audit } from "../lib/audit";
import { forbidden } from "../lib/errors";

type User = typeof schema.users.$inferSelect;
export const TYPES = ["assurance", "voyage", "guide"] as const;
export type Partenaire = { id: string; type: (typeof TYPES)[number]; nom: string; description: string; conditions: string; contact: string; villes: string; site: string; accord: string; actif: boolean; affiche: boolean };
const CLE = "partenaires_navitravel";

export async function tousLesPartenaires(): Promise<Partenaire[]> {
  const [row] = await db.select().from(schema.appSettings).where(eq(schema.appSettings.key, CLE));
  const v = (row?.value ?? {}) as { partenaires?: Partenaire[] };
  return Array.isArray(v.partenaires) ? v.partenaires : [];
}

const t = (max: number) => z.string().trim().max(max).default("");
export const partenairesSchema = z.object({
  partenaires: z.array(z.object({
    id: z.string().trim().max(40).optional(),
    type: z.enum(TYPES),
    nom: z.string().trim().min(2, "Nom du partenaire trop court.").max(120),
    description: t(600), conditions: t(800), contact: t(200), villes: t(300),
    site: z.string().trim().max(200).refine((s) => !s || /^https:\/\/[^\s]+$/.test(s), "Adresse du site : https://…").default(""),
    accord: t(200), // ex. « Convention signée le 15/01/2027 »
    actif: z.boolean().default(true),
    affiche: z.boolean().default(false),
  })).max(60),
});

export async function enregistrerPartenaires(admin: User, raw: unknown) {
  if (admin.role !== "admin") throw forbidden();
  const i = partenairesSchema.parse(raw);
  const partenaires: Partenaire[] = i.partenaires.map((p) => ({ ...p, id: p.id || randomBytes(6).toString("hex") }));
  const value = { partenaires };
  await db.insert(schema.appSettings).values({ key: CLE, value, updatedBy: admin.id }).onConflictDoUpdate({ target: schema.appSettings.key, set: { value, updatedBy: admin.id, updatedAt: new Date() } });
  await audit(admin.id, "partenaires_navitravel", "settings", CLE, { total: partenaires.length, affiches: partenaires.filter((p) => p.actif && p.affiche).length });
  return partenaires;
}

/** Ce que voit le public : assureurs et agences actifs et affichés ; pour les guides, seulement les villes couvertes. */
export async function partenairesPublics() {
  const l = (await tousLesPartenaires()).filter((p) => p.actif);
  const montre = (type: Partenaire["type"]) => l.filter((p) => p.type === type && p.affiche).map(({ nom, description, conditions, site }) => ({ nom, description, conditions, site }));
  const villes = [...new Set(l.filter((p) => p.type === "guide").flatMap((p) => p.villes.split(/[,;]/).map((v) => v.trim()).filter(Boolean)))].sort((a, b) => a.localeCompare(b, "fr"));
  return { assurances: montre("assurance"), agences: montre("voyage"), villesAccueil: villes };
}
