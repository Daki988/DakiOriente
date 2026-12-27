// Frais de dossier et packs d'accompagnement (décembre 2026, décision de l'utilisateur du 11/12/2026).
// Parcours de l'élève :
//   1. il ajoute des formations à sa liste de vœux (10 au plus par année scolaire, réglable) ;
//   2. il dépose les pièces de son dossier et envoie ses vœux ;
//   3. il règle les frais de dossier (25 000 F CFA la première année, réglables, jamais remboursables) : espèces au cabinet,
//      mobile money ou virement — une seule fois pour ses vœux de l'année scolaire ;
//   4. un conseiller Navigoal vérifie le dossier (vérification, jaune), puis le transmet aux écoles (complet, orange) ;
//   5. l'école décide (acceptée, vert ; refusée, rouge).
// Les packs Normal, Médium et Premium n'ont pas de prix affiché : ils se discutent en rendez-vous avec un conseiller
// (gratuit pour ce sujet) et sont activés par l'équipe avec le montant convenu. L'offre n'apparaît qu'en fin de parcours
// (frais réglés ou admission), jamais à l'entrée.
// Réglages : /admin/packs (table app_settings, clé « accompagnement_tarifs »).
import { and, count, desc, eq, gt, gte, inArray, isNotNull, ne, or } from "drizzle-orm";
import { z } from "zod";
import { FRAIS_DOSSIER } from "@/lib/frais-dossier";
import { db, schema } from "../db";
import { audit } from "../lib/audit";
import { AppError, forbidden, notFound } from "../lib/errors";
import { isGuardianOf } from "./guardians";
import { notify } from "./notifications";

type User = typeof schema.users.$inferSelect;
export type Formule = "traitement" | "normal" | "medium" | "premium";
export const FORMULES: Formule[] = ["traitement", "normal", "medium", "premium"];
export const PACKS: Exclude<Formule, "traitement">[] = ["normal", "medium", "premium"];
const RANG: Record<Formule, number> = { traitement: 1, normal: 2, medium: 3, premium: 4 };
/** Validité d'un pack (les frais de dossier valent pour l'année scolaire en cours). */
export const VALIDITE_PACK_JOURS = 365;

export const FORMULE_INFO: Record<Formule, { nom: string; court: string; inclus: string[] }> = {
  traitement: { nom: "Frais de dossier", court: "Frais de dossier", inclus: ["Vérification de ton dossier par un conseiller Navigoal", "Transmission aux écoles de ta liste de vœux"] },
  normal: { nom: "Pack Normal", court: "Normal", inclus: ["Suivi du dossier", "Préinscription dans l'école"] },
  medium: { nom: "Pack Médium", court: "Médium", inclus: ["Suivi du dossier", "Préinscription dans l'école", "NaviTravel : billet, visa, accueil, assurance", "Rendez-vous conseiller d'orientation inclus"] },
  premium: { nom: "Pack Premium", court: "Premium", inclus: ["Suivi du dossier", "Préinscription dans l'école", "NaviTravel : billet, visa, accueil, assurance", "Navilease : recherche et réservation du logement", "Rendez-vous conseiller d'orientation inclus"] },
};

export type Tarifs = { devise: string; traitement: number; voeux: number; rdv: { prix: number; dureeMin: number } };
export const TARIFS_DEFAUT: Tarifs = { devise: "XAF", traitement: FRAIS_DOSSIER, voeux: 10, rdv: { prix: 10000, dureeMin: 45 } };
const CLE = "accompagnement_tarifs";

export async function tarifs(): Promise<Tarifs> {
  const [row] = await db.select().from(schema.appSettings).where(eq(schema.appSettings.key, CLE));
  const v = (row?.value ?? {}) as Partial<Tarifs>;
  return { devise: "XAF", traitement: v.traitement ?? TARIFS_DEFAUT.traitement, voeux: v.voeux ?? TARIFS_DEFAUT.voeux, rdv: { ...TARIFS_DEFAUT.rdv, ...(v.rdv ?? {}) } };
}

const montant = z.coerce.number().int().min(0).max(100_000_000);
export const tarifsSchema = z.object({
  traitement: montant,
  voeux: z.coerce.number().int().min(1, "Au moins un vœu.").max(50),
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

/** Année scolaire en cours (1er septembre → 31 août, heure de Libreville). */
export function anneeScolaire(d = new Date()) {
  const an = d.getUTCMonth() >= 8 ? d.getUTCFullYear() : d.getUTCFullYear() - 1;
  return { debut: new Date(Date.UTC(an, 8, 1, -1)), fin: new Date(Date.UTC(an + 1, 7, 31, 22, 59, 59)), libelle: `${an}-${an + 1}` };
}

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

/** Vœux de l'année scolaire : candidatures créées depuis le 1er septembre (brouillons compris, vœux retirés avant l'envoi exclus). */
export async function voeuxUtilises(eleveId: string) {
  const [r] = await db.select({ n: count() }).from(schema.applications)
    .where(and(eq(schema.applications.studentId, eleveId), gte(schema.applications.createdAt, anneeScolaire().debut),
      or(ne(schema.applications.status, "desistee"), isNotNull(schema.applications.submittedAt))));
  return Number(r?.n ?? 0);
}

/** Liste de vœux de l'année : clôturée le jour où l'élève soumet son dossier (un seul envoi à toutes ses écoles). */
export async function listeCloturee(eleveId: string) {
  const [r] = await db.select().from(schema.listesVoeux).where(and(eq(schema.listesVoeux.eleveId, eleveId), eq(schema.listesVoeux.annee, anneeScolaire().libelle)));
  return r?.clotureeLe ?? null;
}

export async function cloturerListe(eleveId: string) {
  const annee = anneeScolaire().libelle, now = new Date();
  await db.insert(schema.listesVoeux).values({ eleveId, annee, clotureeLe: now }).onConflictDoUpdate({ target: [schema.listesVoeux.eleveId, schema.listesVoeux.annee], set: { clotureeLe: now } });
}

/** Équipe Navigoal : rouvrir la liste d'un élève (vœux refusés, changement de projet…), motif obligatoire. */
export async function rouvrirListe(admin: User, eleveId: string, raw: { motif?: unknown }) {
  if (admin.role !== "admin") throw forbidden();
  const motif = z.string().trim().min(3, "Indiquez le motif de la réouverture.").max(300).parse(raw.motif);
  const annee = anneeScolaire().libelle;
  await db.update(schema.listesVoeux).set({ clotureeLe: null, rouverteLe: new Date(), rouvertePar: admin.id }).where(and(eq(schema.listesVoeux.eleveId, eleveId), eq(schema.listesVoeux.annee, annee)));
  await audit(admin.id, "liste_voeux_rouverte", "user", eleveId, { annee, motif });
  await notify(eleveId, { kind: "accompagnement", title: "Ta liste de vœux est rouverte", body: `L'équipe Navigoal a rouvert ta liste de vœux ${annee} : tu peux ajouter des formations puis soumettre ton dossier pour elles.`, link: "/espace/candidatures", channels: ["app", "email"] });
  return { ok: true };
}

/** Refuse un vœu de plus que le plafond de l'année scolaire, ou après la clôture de la liste. */
export async function verifierQuota(eleveId: string) {
  if (await listeCloturee(eleveId)) throw new AppError(`Ta liste de vœux ${anneeScolaire().libelle} est clôturée : ton dossier a été soumis à l'équipe Navigoal. Un conseiller peut la rouvrir si besoin.`, 400, "liste_cloturee");
  const [t, n] = await Promise.all([tarifs(), voeuxUtilises(eleveId)]);
  if (n >= t.voeux) throw new AppError(`Ta liste de vœux est complète : ${t.voeux} formations au plus pour l'année scolaire ${anneeScolaire().libelle}. Retire un vœu pour en ajouter un autre.`, 400, "voeux_max");
}

async function verifierEleve(viewer: User, eleveId: string) {
  if (viewer.id === eleveId) { if (!["eleve", "etudiant"].includes(viewer.role)) throw forbidden(); return; }
  if (viewer.role === "admin") return;
  if (viewer.role === "parent" && (await isGuardianOf(viewer.id, eleveId))) return;
  throw forbidden();
}

const packsInfo = () => PACKS.map((f) => ({ id: f, ...FORMULE_INFO[f] }));

/** Ce que voit l'élève (ou son parent) : frais de dossier, vœux, couverture, paiement attendu ; packs en fin de parcours. */
export async function offre(viewer: User, eleveId: string) {
  await verifierEleve(viewer, eleveId);
  const t = await tarifs();
  const c = await couverture(eleveId);
  const enAttente = await db.select().from(schema.accompagnements)
    .where(and(eq(schema.accompagnements.eleveId, eleveId), eq(schema.accompagnements.statut, "en_attente"))).orderBy(desc(schema.accompagnements.createdAt)).limit(1);
  const apps = await db.select({ status: schema.applications.status }).from(schema.applications).where(eq(schema.applications.studentId, eleveId));
  const annee = anneeScolaire();
  // L'offre de packs arrive à la fin : frais de dossier réglés ou admission obtenue.
  const packsVisibles = c.meilleure !== null || apps.some((a) => a.status === "acceptee");
  return {
    devise: t.devise, rdv: t.rdv, anneeScolaire: annee.libelle, finAnnee: annee.fin,
    fraisDossier: { prix: t.traitement, voeux: t.voeux, utilises: await voeuxUtilises(eleveId) },
    couverture: { formule: c.meilleure, nom: c.meilleure ? FORMULE_INFO[c.meilleure].nom : null, expireLe: c.expireLe },
    paiementEnCours: enAttente[0] ? { formule: enAttente[0].formule, reference: enAttente[0].paymentReference, montant: enAttente[0].montant } : null,
    listeCloturee: await listeCloturee(eleveId),
    dossiersEnAttente: apps.filter((a) => a.status === "paiement_requis").length,
    packsVisibles, packs: packsVisibles ? packsInfo() : [],
  };
}

/** Sans élève choisi (parent sans enfant sélectionné, administrateur) : frais de dossier seulement. */
export async function offrePublique() {
  const t = await tarifs();
  const annee = anneeScolaire();
  return { devise: t.devise, rdv: t.rdv, anneeScolaire: annee.libelle, finAnnee: annee.fin, fraisDossier: { prix: t.traitement, voeux: t.voeux, utilises: 0 }, couverture: { formule: null, nom: null, expireLe: null }, paiementEnCours: null, listeCloturee: null, dossiersEnAttente: 0, packsVisibles: false, packs: [] };
}

/** Règlement des frais de dossier : crée la ligne puis lance le paiement. Les packs ne se commandent pas en ligne. */
export async function commander(viewer: User, eleveId: string, raw: { formule?: unknown; moyen?: unknown; telephone?: unknown }) {
  await verifierEleve(viewer, eleveId);
  if (viewer.role === "admin") throw new AppError("Un administrateur ne paie pas pour un élève : utilisez l'activation manuelle.", 403);
  if ((raw.formule ?? "traitement") !== "traitement") throw new AppError("Les packs se discutent avec un conseiller Navigoal : prends rendez-vous depuis la page Conseiller.", 400, "pack_sur_rendez_vous");
  const moyen = z.string().trim().min(2).max(30).parse(raw.moyen);
  // Frais de dossier : mobile money, virement ou espèces en agence (pas de carte).
  if (moyen === "carte") throw new AppError("Frais de dossier : règle par mobile money, par virement ou en espèces en agence.", 400, "moyen");
  const telephone = raw.telephone ? z.string().trim().max(30).parse(raw.telephone) : null;
  if (await estCouvert(eleveId)) throw new AppError("Tes frais de dossier sont déjà réglés pour cette année scolaire.");
  const t = await tarifs();
  const [eleve] = await db.select().from(schema.users).where(eq(schema.users.id, eleveId));
  if (!eleve) throw notFound("Élève");
  // Une seule demande de paiement en cours : la précédente est remplacée (moyen changé, paiement abandonné).
  await db.update(schema.accompagnements).set({ statut: "annule" }).where(and(eq(schema.accompagnements.eleveId, eleveId), eq(schema.accompagnements.statut, "en_attente")));
  const [acc] = await db.insert(schema.accompagnements).values({ eleveId, payeurId: viewer.id, formule: "traitement", prix: t.traitement, montant: t.traitement, devise: t.devise }).returning();
  if (!acc.montant) { await activer(acc.id, null); return { redirectUrl: null, active: true }; }
  const { initiatePayment } = await import("./payments");
  const { payment, redirectUrl } = await initiatePayment(viewer, {
    kind: "accompagnement", amount: acc.montant, currency: acc.devise, method: moyen, telephone,
    description: `Frais de dossier ${anneeScolaire().libelle} · ${eleve.firstName} ${eleve.lastName}`, beneficiaryId: eleveId !== viewer.id ? eleveId : undefined,
    meta: { accompagnementId: acc.id },
  });
  await db.update(schema.accompagnements).set({ paymentReference: payment.reference }).where(eq(schema.accompagnements.id, acc.id));
  await audit(viewer.id, "accompagnement_commande", "accompagnement", acc.id, { formule: "traitement", montant: acc.montant, eleveId });
  return { redirectUrl, active: false, reference: payment.reference };
}

/** Paiement confirmé (ou activation manuelle) : formule active, et les vœux en attente partent en vérification. */
export async function activer(accompagnementId: string, adminId: string | null) {
  const now = new Date();
  const [row] = await db.select().from(schema.accompagnements).where(eq(schema.accompagnements.id, accompagnementId));
  if (!row) return null;
  const expire = row.formule === "traitement" ? anneeScolaire(now).fin : new Date(now.getTime() + VALIDITE_PACK_JOURS * 864e5);
  const [a] = await db.update(schema.accompagnements).set({ statut: "actif", activeLe: now, expireLe: expire })
    .where(and(eq(schema.accompagnements.id, accompagnementId), eq(schema.accompagnements.statut, "en_attente"))).returning();
  if (!a) return null;
  await audit(adminId, "accompagnement_active", "accompagnement", a.id, { formule: a.formule, eleveId: a.eleveId });
  const info = FORMULE_INFO[a.formule as Formule];
  const jusqua = a.expireLe!.toLocaleDateString("fr-FR", { timeZone: "Africa/Libreville", dateStyle: "long" });
  const corps = a.formule === "traitement" ? `Valables jusqu'au ${jusqua}. Un conseiller Navigoal vérifie maintenant ton dossier avant de le transmettre aux écoles de ta liste de vœux.` : `Valable jusqu'au ${jusqua}.\n${info.inclus.join(" · ")}`;
  await notify(a.eleveId, { kind: "accompagnement", title: a.formule === "traitement" ? "Frais de dossier reçus" : `${info.nom} activé`, body: corps, link: "/espace/accompagnement", channels: ["app", "email", "sms"] });
  const parents = await db.select({ p: schema.guardianships.parentId }).from(schema.guardianships).where(and(eq(schema.guardianships.childId, a.eleveId), eq(schema.guardianships.status, "actif")));
  for (const p of parents) if (p.p && p.p !== a.payeurId) await notify(p.p, { kind: "accompagnement", title: a.formule === "traitement" ? "Frais de dossier de votre enfant reçus" : `${info.nom} activé pour votre enfant`, link: `/parent/accompagnement?eleve=${a.eleveId}` });
  // Les vœux envoyés qui n'attendaient que le paiement passent en vérification.
  const { versVerificationApresPaiement } = await import("./applications");
  await versVerificationApresPaiement(a.eleveId);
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

/**
 * Activation par l'équipe : frais de dossier reçus hors plateforme, ou pack convenu avec un conseiller
 * (montant convenu obligatoire pour un pack, aucun prix n'étant affiché). Motif obligatoire.
 */
export async function activerManuellement(admin: User, eleveId: string, raw: { formule?: unknown; motif?: unknown; montant?: unknown }) {
  if (admin.role !== "admin") throw forbidden();
  const formule = z.enum(["traitement", "normal", "medium", "premium"]).parse(raw.formule);
  const motif = z.string().trim().min(3, "Indiquez le motif (référence du règlement, rendez-vous, geste commercial…).").max(300).parse(raw.motif);
  const [e] = await db.select({ id: schema.users.id, role: schema.users.role }).from(schema.users).where(eq(schema.users.id, eleveId));
  if (!e || !["eleve", "etudiant"].includes(e.role)) throw notFound("Élève");
  const t = await tarifs();
  const vide = raw.montant === undefined || raw.montant === null || raw.montant === "";
  if (vide && formule !== "traitement") throw new AppError("Indiquez le montant convenu avec la famille pour ce pack (0 s'il est offert).");
  const regle = vide ? t.traitement : montant.parse(raw.montant);
  const [acc] = await db.insert(schema.accompagnements).values({ eleveId, payeurId: null, formule, prix: formule === "traitement" ? t.traitement : regle, montant: regle, devise: t.devise, paymentReference: `manuel : ${motif}` }).returning();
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
