// Accompagnement des élèves (décembre 2026) : frais de traitement du dossier et packs Normal, Médium, Premium.
// - Après l'envoi d'une candidature, l'équipe Navigoal vérifie le dossier (pièces conformes ou à corriger).
// - Dossier conforme : il part à l'école si l'élève est couvert (frais de traitement ou pack en cours de validité),
//   sinon le paiement est demandé ; le dossier part dès le paiement confirmé.
// - Une formule couvre toutes les candidatures de l'élève pendant 12 mois ; passer à une formule supérieure
//   ne coûte que la différence avec ce qui a déjà été réglé sur la période.
// - Médium et Premium : rendez-vous avec un conseiller d'orientation sans frais.
// Tarifs réglés par l'administrateur (/admin/packs, table app_settings, clé « accompagnement_tarifs »).
import { and, desc, eq, gt, inArray } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "../db";
import { audit } from "../lib/audit";
import { AppError, forbidden, notFound } from "../lib/errors";
import { isGuardianOf } from "./guardians";
import { notify } from "./notifications";

type User = typeof schema.users.$inferSelect;
export type Formule = "traitement" | "normal" | "medium" | "premium";
export const FORMULES: Formule[] = ["traitement", "normal", "medium", "premium"];
const RANG: Record<Formule, number> = { traitement: 1, normal: 2, medium: 3, premium: 4 };
export const VALIDITE_JOURS = 365;

export const FORMULE_INFO: Record<Formule, { nom: string; court: string; inclus: string[] }> = {
  traitement: { nom: "Frais de traitement du dossier", court: "Traitement du dossier", inclus: ["Vérification de tes pièces par l'équipe Navigoal", "Transmission de tes candidatures aux écoles"] },
  normal: { nom: "Pack Normal", court: "Normal", inclus: ["Suivi du dossier", "Préinscription dans l'école"] },
  medium: { nom: "Pack Médium", court: "Médium", inclus: ["Suivi du dossier", "Préinscription dans l'école", "NaviTravel : billet, visa, accueil, assurance", "Rendez-vous conseiller d'orientation inclus"] },
  premium: { nom: "Pack Premium", court: "Premium", inclus: ["Suivi du dossier", "Préinscription dans l'école", "NaviTravel : billet, visa, accueil, assurance", "Navilease : recherche et réservation du logement", "Rendez-vous conseiller d'orientation inclus"] },
};

export type Tarifs = { devise: string; traitement: number; normal: number | null; medium: number | null; premium: number | null; rdv: { prix: number; dureeMin: number } };
export const TARIFS_DEFAUT: Tarifs = { devise: "XAF", traitement: 50000, normal: null, medium: 400000, premium: 500000, rdv: { prix: 10000, dureeMin: 45 } };
const CLE = "accompagnement_tarifs";

export async function tarifs(): Promise<Tarifs> {
  const [row] = await db.select().from(schema.appSettings).where(eq(schema.appSettings.key, CLE));
  const v = (row?.value ?? {}) as Partial<Tarifs>;
  return { ...TARIFS_DEFAUT, ...v, rdv: { ...TARIFS_DEFAUT.rdv, ...(v.rdv ?? {}) } };
}

const montant = z.coerce.number().int().min(0).max(100_000_000);
export const tarifsSchema = z.object({
  traitement: montant,
  normal: montant.nullable(),
  medium: montant.nullable(),
  premium: montant.nullable(),
  rdv: z.object({ prix: montant, dureeMin: z.coerce.number().int().min(15).max(180) }),
});

export async function enregistrerTarifs(admin: User, raw: unknown) {
  if (admin.role !== "admin") throw forbidden();
  const i = tarifsSchema.parse(raw);
  const value: Tarifs = { devise: "XAF", ...i };
  await db.insert(schema.appSettings).values({ key: CLE, value, updatedBy: admin.id }).onConflictDoUpdate({ target: schema.appSettings.key, set: { value, updatedBy: admin.id, updatedAt: new Date() } });
  await audit(admin.id, "tarifs_accompagnement", "settings", CLE, value);
  return value;
}

const prixDe = (t: Tarifs, f: Formule) => (f === "traitement" ? t.traitement : t[f]);

/** Formules en cours de validité d'un élève (la plus haute en premier). */
export async function couverture(eleveId: string) {
  const rows = await db.select().from(schema.accompagnements)
    .where(and(eq(schema.accompagnements.eleveId, eleveId), eq(schema.accompagnements.statut, "actif"), gt(schema.accompagnements.expireLe, new Date())))
    .orderBy(desc(schema.accompagnements.activeLe));
  rows.sort((a, b) => RANG[b.formule as Formule] - RANG[a.formule as Formule]);
  return { actives: rows, meilleure: (rows[0]?.formule ?? null) as Formule | null, expireLe: rows[0]?.expireLe ?? null };
}

export const estCouvert = async (eleveId: string) => (await couverture(eleveId)).meilleure !== null;
/** Rendez-vous conseiller sans frais : pack Médium ou Premium en cours. */
export async function rdvInclus(eleveId: string) {
  const m = (await couverture(eleveId)).meilleure;
  return m === "medium" || m === "premium" ? m : null;
}

async function verifierEleve(viewer: User, eleveId: string) {
  if (viewer.id === eleveId) { if (!["eleve", "etudiant"].includes(viewer.role)) throw forbidden(); return; }
  if (viewer.role === "admin") return;
  if (viewer.role === "parent" && (await isGuardianOf(viewer.id, eleveId))) return;
  throw forbidden();
}

/** Formules et prix, sans élève (parent qui n'a pas encore choisi d'enfant, administrateur). */
export async function offrePublique() {
  const t = await tarifs();
  const formules = FORMULES.map((f) => { const prix = prixDe(t, f); return { id: f, ...FORMULE_INFO[f], prix, aPayer: prix, disponible: prix !== null, actuelle: false }; });
  return { devise: t.devise, validiteJours: VALIDITE_JOURS, rdv: t.rdv, formules, couverture: { formule: null, expireLe: null, regle: 0 }, paiementEnCours: null, dossiersEnAttente: 0 };
}

/** Ce que voit l'élève (ou son parent) : formules, prix, ce qui reste à payer, couverture en cours, paiement attendu. */
export async function offre(viewer: User, eleveId: string) {
  await verifierEleve(viewer, eleveId);
  const t = await tarifs();
  const c = await couverture(eleveId);
  const deja = c.actives.reduce((s, a) => s + a.montant, 0);
  const rang = c.meilleure ? RANG[c.meilleure] : 0;
  const formules = FORMULES.map((f) => {
    const prix = prixDe(t, f);
    const disponible = prix !== null && RANG[f] > rang;
    return { id: f, ...FORMULE_INFO[f], prix, aPayer: prix === null ? null : Math.max(0, prix - deja), disponible, actuelle: c.meilleure === f };
  });
  const enAttente = await db.select().from(schema.accompagnements)
    .where(and(eq(schema.accompagnements.eleveId, eleveId), eq(schema.accompagnements.statut, "en_attente"))).orderBy(desc(schema.accompagnements.createdAt)).limit(1);
  const dossiersEnAttente = await db.select({ id: schema.applications.id }).from(schema.applications)
    .where(and(eq(schema.applications.studentId, eleveId), eq(schema.applications.status, "paiement_requis")));
  return { devise: t.devise, validiteJours: VALIDITE_JOURS, rdv: t.rdv, formules, couverture: { formule: c.meilleure, expireLe: c.expireLe, regle: deja }, paiementEnCours: enAttente[0] ? { formule: enAttente[0].formule, reference: enAttente[0].paymentReference } : null, dossiersEnAttente: dossiersEnAttente.length };
}

/** Commande d'une formule : crée la ligne puis lance le paiement (mobile money, carte, espèces). */
export async function commander(viewer: User, eleveId: string, raw: { formule?: unknown; moyen?: unknown; telephone?: unknown }) {
  await verifierEleve(viewer, eleveId);
  if (viewer.role === "admin") throw new AppError("Un administrateur ne paie pas pour un élève : utilisez l'activation manuelle.", 403);
  const formule = z.enum(["traitement", "normal", "medium", "premium"]).parse(raw.formule);
  const moyen = z.string().trim().min(2).max(30).parse(raw.moyen);
  const telephone = raw.telephone ? z.string().trim().max(30).parse(raw.telephone) : null;
  const o = await offre(viewer, eleveId);
  const f = o.formules.find((x) => x.id === formule)!;
  if (f.prix === null) throw new AppError("Cette formule n'est pas encore proposée.");
  if (!f.disponible) throw new AppError("Tu bénéficies déjà de cette formule ou d'une formule supérieure.");
  const [eleve] = await db.select().from(schema.users).where(eq(schema.users.id, eleveId));
  if (!eleve) throw notFound("Élève");
  const [acc] = await db.insert(schema.accompagnements).values({ eleveId, payeurId: viewer.id, formule, prix: f.prix, montant: f.aPayer ?? f.prix, devise: o.devise }).returning();
  if (!acc.montant) { await activer(acc.id, null); return { redirectUrl: null, active: true }; }
  const { initiatePayment } = await import("./payments");
  const { payment, redirectUrl } = await initiatePayment(viewer, {
    kind: "accompagnement", amount: acc.montant, currency: acc.devise, method: moyen, telephone,
    description: `${FORMULE_INFO[formule].nom} · ${eleve.firstName} ${eleve.lastName}`, beneficiaryId: eleveId !== viewer.id ? eleveId : undefined,
    meta: { accompagnementId: acc.id },
  });
  await db.update(schema.accompagnements).set({ paymentReference: payment.reference }).where(eq(schema.accompagnements.id, acc.id));
  await audit(viewer.id, "accompagnement_commande", "accompagnement", acc.id, { formule, montant: acc.montant, eleveId });
  return { redirectUrl, active: false, reference: payment.reference };
}

/** Paiement confirmé (ou activation manuelle par l'admin) : la formule devient active 12 mois et les dossiers en attente partent. */
export async function activer(accompagnementId: string, adminId: string | null) {
  const now = new Date();
  const [a] = await db.update(schema.accompagnements).set({ statut: "actif", activeLe: now, expireLe: new Date(now.getTime() + VALIDITE_JOURS * 864e5) })
    .where(and(eq(schema.accompagnements.id, accompagnementId), eq(schema.accompagnements.statut, "en_attente"))).returning();
  if (!a) return null;
  await audit(adminId, "accompagnement_active", "accompagnement", a.id, { formule: a.formule, eleveId: a.eleveId });
  const info = FORMULE_INFO[a.formule as Formule];
  await notify(a.eleveId, { kind: "accompagnement", title: `${info.nom} activé`, body: `Valable jusqu'au ${a.expireLe!.toLocaleDateString("fr-FR", { timeZone: "Africa/Libreville", dateStyle: "long" })}.\n${info.inclus.join(" · ")}`, link: "/espace/accompagnement", channels: ["app", "email", "sms"] });
  const parents = await db.select({ p: schema.guardianships.parentId }).from(schema.guardianships).where(and(eq(schema.guardianships.childId, a.eleveId), eq(schema.guardianships.status, "actif")));
  for (const p of parents) if (p.p && p.p !== a.payeurId) await notify(p.p, { kind: "accompagnement", title: `${info.nom} activé pour votre enfant`, link: "/parent/accompagnement" });
  // Les dossiers vérifiés qui n'attendaient que le paiement partent aux écoles.
  const { transmettre } = await import("./applications");
  const attente = await db.select({ id: schema.applications.id }).from(schema.applications).where(and(eq(schema.applications.studentId, a.eleveId), eq(schema.applications.status, "paiement_requis")));
  for (const d of attente) await transmettre(d.id, null, "Frais de traitement réglés");
  return a;
}

/** Paiement échoué ou abandonné : la commande est annulée (l'élève peut recommencer). */
export async function annulerCommande(accompagnementId: string) {
  await db.update(schema.accompagnements).set({ statut: "annule" }).where(and(eq(schema.accompagnements.id, accompagnementId), eq(schema.accompagnements.statut, "en_attente")));
}

// ---------------------------------------------------------------- Administration
export async function listeAdmin(admin: User, f: { statut?: string } = {}) {
  if (admin.role !== "admin") throw forbidden();
  const statut = ["en_attente", "actif", "annule"].includes(f.statut ?? "") ? f.statut! : undefined;
  return db.select({ a: schema.accompagnements, e: { id: schema.users.id, firstName: schema.users.firstName, lastName: schema.users.lastName, country: schema.users.country, email: schema.users.email, phone: schema.users.phone } })
    .from(schema.accompagnements).innerJoin(schema.users, eq(schema.users.id, schema.accompagnements.eleveId))
    .where(statut ? eq(schema.accompagnements.statut, statut) : undefined).orderBy(desc(schema.accompagnements.createdAt)).limit(300);
}

/** Activation sans paiement en ligne (règlement reçu hors plateforme, geste commercial) : motif obligatoire. */
export async function activerManuellement(admin: User, eleveId: string, raw: { formule?: unknown; motif?: unknown; montant?: unknown }) {
  if (admin.role !== "admin") throw forbidden();
  const formule = z.enum(["traitement", "normal", "medium", "premium"]).parse(raw.formule);
  const motif = z.string().trim().min(3, "Indiquez le motif (référence du règlement, geste commercial…).").max(300).parse(raw.motif);
  const [e] = await db.select({ id: schema.users.id, role: schema.users.role }).from(schema.users).where(eq(schema.users.id, eleveId));
  if (!e || !["eleve", "etudiant"].includes(e.role)) throw notFound("Élève");
  const t = await tarifs();
  const prix = prixDe(t, formule) ?? 0;
  const regle = raw.montant === undefined || raw.montant === null || raw.montant === "" ? prix : z.coerce.number().int().min(0).max(100_000_000).parse(raw.montant);
  const [acc] = await db.insert(schema.accompagnements).values({ eleveId, payeurId: null, formule, prix, montant: regle, devise: t.devise, paymentReference: `manuel : ${motif}` }).returning();
  await audit(admin.id, "accompagnement_manuel", "accompagnement", acc.id, { formule, motif, montant: regle });
  return activer(acc.id, admin.id);
}

/** Formule en cours de chaque élève d'une liste (affichage dans le back-office). */
export async function formulesDe(eleveIds: string[]) {
  if (!eleveIds.length) return {} as Record<string, Formule>;
  const rows = await db.select({ e: schema.accompagnements.eleveId, f: schema.accompagnements.formule }).from(schema.accompagnements)
    .where(and(inArray(schema.accompagnements.eleveId, eleveIds), eq(schema.accompagnements.statut, "actif"), gt(schema.accompagnements.expireLe, new Date())));
  const out: Record<string, Formule> = {};
  for (const r of rows) if (!out[r.e] || RANG[r.f as Formule] > RANG[out[r.e]]) out[r.e] = r.f as Formule;
  return out;
}
