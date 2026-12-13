// Alertes e-mail de l'équipe Navigoal (13/12/2026) : à chaque événement de suivi (liste de vœux soumise,
// preuve de paiement, dossier à vérifier, pièces corrigées, école choisie, rendez-vous, nouveau compte),
// un e-mail part vers les adresses de l'équipe réglées dans /admin/accompagnement, en plus des notifications
// des comptes administrateurs. Événements activables un par un.
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "../db";
import { audit } from "../lib/audit";
import { forbidden } from "../lib/errors";
import { sendEmail } from "../lib/messaging-channels";

type User = typeof schema.users.$inferSelect;
const CLE = "alertes_equipe";

export const EVENEMENTS = {
  candidature: "Liste de vœux soumise (dossier déposé)",
  preuve: "Preuve de paiement déposée",
  verification: "Dossier à vérifier (frais de dossier réglés)",
  correction: "Pièces corrigées renvoyées par un élève",
  choix: "École choisie par un élève admis",
  rendez_vous: "Demande de rendez-vous avec un conseiller",
  inscription: "Nouveau compte élève, étudiant ou parent",
  intrusion: "Piège anti-copie déclenché (code du site fouillé)",
} as const;
export type Evenement = keyof typeof EVENEMENTS;

export type ReglagesAlertes = { adresses: string[]; evenements: Record<Evenement, boolean> };

const DEFAUT: ReglagesAlertes = {
  adresses: ["tricya.mengue@navigoal.net", "francois.oyabi@navigoal.net", "daril.oyemba@navigoal.net"],
  evenements: { candidature: true, preuve: true, verification: true, correction: true, choix: true, rendez_vous: true, inscription: false, intrusion: true },
};

export async function reglagesAlertes(): Promise<ReglagesAlertes> {
  const [row] = await db.select().from(schema.appSettings).where(eq(schema.appSettings.key, CLE));
  const v = (row?.value ?? null) as Partial<ReglagesAlertes> | null;
  if (!v) return DEFAUT;
  return { adresses: Array.isArray(v.adresses) ? v.adresses : DEFAUT.adresses, evenements: { ...DEFAUT.evenements, ...(v.evenements ?? {}) } };
}

const schemaReglages = z.object({
  adresses: z.array(z.string().trim().toLowerCase().email("Adresse e-mail invalide.")).max(20),
  evenements: z.object(Object.fromEntries(Object.keys(EVENEMENTS).map((k) => [k, z.boolean()])) as Record<Evenement, z.ZodBoolean>),
});

export async function vueAdmin(admin: User) {
  if (admin.role !== "admin") throw forbidden();
  return { ...(await reglagesAlertes()), libelles: EVENEMENTS };
}

export async function enregistrerAlertes(admin: User, raw: unknown) {
  if (admin.role !== "admin") throw forbidden();
  const i = schemaReglages.parse(raw);
  const value = { adresses: [...new Set(i.adresses)], evenements: i.evenements };
  await db.insert(schema.appSettings).values({ key: CLE, value, updatedBy: admin.id }).onConflictDoUpdate({ target: schema.appSettings.key, set: { value, updatedBy: admin.id, updatedAt: new Date() } });
  await audit(admin.id, "alertes_equipe", "settings", CLE, { adresses: value.adresses.length, actifs: Object.values(i.evenements).filter(Boolean).length });
  return { ...value, libelles: EVENEMENTS };
}

/**
 * Envoie l'alerte aux adresses de l'équipe si l'événement est activé. Les adresses qui sont déjà celles d'un compte
 * administrateur actif notifié par e-mail pour ce même événement sont sautées (`adminsPrevenus`) : pas de doublon.
 * Ne lève jamais d'erreur (une alerte ne doit pas faire échouer l'action de l'élève).
 */
export async function alerterEquipe(evt: Evenement, m: { titre: string; texte: string; lien: string }, o: { adminsPrevenus?: boolean } = {}) {
  try {
    const r = await reglagesAlertes();
    if (!r.evenements[evt] || !r.adresses.length) return 0;
    let dest = r.adresses;
    if (o.adminsPrevenus) {
      const admins = await db.select({ email: schema.users.email }).from(schema.users).where(and(eq(schema.users.role, "admin"), eq(schema.users.status, "actif")));
      const deja = new Set(admins.map((a) => a.email?.toLowerCase()).filter(Boolean));
      dest = dest.filter((d) => !deja.has(d));
    }
    let n = 0;
    for (const to of dest) if (await sendEmail({ to, subject: `Navigoal équipe · ${m.titre}`, titre: m.titre, text: m.texte, action: { label: "Ouvrir dans le back-office", url: m.lien } })) n++;
    return n;
  } catch (e) {
    console.error("alerterEquipe", evt, e);
    return 0;
  }
}
