import { and, desc, eq, ilike, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "../db";
import { audit } from "../lib/audit";
import { nextNumber } from "../lib/counters";
import { AppError, forbidden, notFound } from "../lib/errors";
import { assertConsentIfMinor, isGuardianOf } from "./guardians";
import { assertMember, publishable } from "./establishments";
import { notify } from "./notifications";
import { ficheDe, piecesDeCandidature } from "./dossier";

type User = typeof schema.users.$inferSelect;
type Status = (typeof schema.applicationStatusEnum.enumValues)[number];

export const STATUS_LABEL: Record<Status, string> = {
  brouillon: "Brouillon", verification_navigoal: "Vérification par Navigoal", paiement_requis: "Paiement attendu", soumise: "Transmise à l'école", paiement_confirme: "Paiement confirmé", en_verification: "Dossier en vérification", complet: "Dossier complet",
  en_traitement: "En cours de traitement", piece_demandee: "Pièce demandée", acceptee: "Acceptée", refusee: "Refusée", liste_attente: "Liste d'attente", desistee: "Désistement",
};

/** Transitions autorisées côté établissement. */
const SCHOOL_TRANSITIONS: Partial<Record<Status, Status[]>> = {
  soumise: ["en_verification", "piece_demandee", "refusee"],
  paiement_confirme: ["en_verification", "piece_demandee", "refusee"],
  en_verification: ["complet", "piece_demandee", "refusee"],
  piece_demandee: ["en_verification", "refusee"],
  complet: ["en_traitement", "acceptee", "refusee", "liste_attente"],
  en_traitement: ["acceptee", "refusee", "liste_attente"],
  liste_attente: ["acceptee", "refusee"],
};

async function addEvent(applicationId: string, status: Status, authorId: string | null, note?: string) {
  await db.insert(schema.applicationEvents).values({ applicationId, status, authorId, note: note ?? null });
}

export async function createDraft(student: User, programId: string) {
  if (!["eleve", "etudiant"].includes(student.role)) throw forbidden();
  const [p] = await db.select().from(schema.programs).where(and(eq(schema.programs.id, programId), eq(schema.programs.active, true), publishable));
  if (!p) throw notFound("Formation");
  const existing = await db.select().from(schema.applications).where(and(eq(schema.applications.studentId, student.id), eq(schema.applications.programId, programId), sql`${schema.applications.status} not in ('refusee','desistee')`)).limit(1);
  if (existing[0]) return existing[0];
  // Calendrier des candidatures de l'école (dates propres, sinon année universitaire marocaine).
  await (await import("./calendrier-candidatures")).verifierOuvert(p.establishmentId);
  // Liste de vœux : 10 formations au plus par année scolaire (réglable dans /admin/packs).
  await (await import("./accompagnement")).verifierQuota(student.id);
  const number = await nextNumber("", 5);
  const [a] = await db.insert(schema.applications).values({ number, studentId: student.id, programId, establishmentId: p.establishmentId }).returning();
  await addEvent(a.id, "brouillon", student.id);
  return a;
}

export const draftSchema = z.object({ motivation: z.string().max(5000).optional(), answers: z.record(z.string(), z.string().max(2000)).optional(), documentIds: z.array(z.string()).max(30).optional(), campaignId: z.string().optional().nullable(), campus: z.string().max(80).optional().nullable() });

async function ownApplication(student: User, id: string) {
  const [a] = await db.select().from(schema.applications).where(and(eq(schema.applications.id, id), eq(schema.applications.studentId, student.id)));
  if (!a) throw notFound("Candidature");
  return a;
}

export async function updateDraft(student: User, id: string, raw: z.input<typeof draftSchema>) {
  const a = await ownApplication(student, id);
  if (!["brouillon", "piece_demandee"].includes(a.status)) throw new AppError("Cette candidature n'est plus modifiable.");
  const i = draftSchema.parse(raw);
  if (i.documentIds?.length) {
    const owned = await db.select({ id: schema.documents.id }).from(schema.documents).where(and(eq(schema.documents.ownerId, student.id), inArray(schema.documents.id, i.documentIds)));
    if (owned.length !== new Set(i.documentIds).size) throw forbidden();
  }
  if (i.campus) {
    const [p] = await db.select({ campuses: schema.programs.campuses }).from(schema.programs).where(eq(schema.programs.id, a.programId));
    if (!p.campuses.includes(i.campus)) throw new AppError("Ce campus ne propose pas cette formation.");
  }
  const [u] = await db.update(schema.applications).set(i).where(eq(schema.applications.id, id)).returning();
  return u;
}

/** Pièces obligatoires manquantes (codes) : pièces de la formation, fiche et pièces propres à l'école, pièces demandées en complément. */
export async function missingDocuments(a: typeof schema.applications.$inferSelect) {
  return (await piecesDeCandidature(a)).manquantes.map((p) => p.code);
}

/**
 * Envoi (décembre 2026) : vérifie pièces et consentement, puis le dossier passe à l'équipe Navigoal, qui le vérifie
 * avant de le transmettre à l'école (après règlement des frais de traitement ou d'un pack : voir accompagnement.ts).
 * Pièces complémentaires demandées par l'école : elles repartent directement à l'école.
 */
export async function submitApplication(student: User, id: string, opts: { groupe?: boolean } = {}) {
  let a = await ownApplication(student, id);
  if (a.status !== "brouillon" && a.status !== "piece_demandee") throw new AppError("Candidature déjà envoyée.");
  await assertConsentIfMinor(student);
  // Premier envoi : seulement pendant les dates de candidature de l'école (un dossier déjà envoyé peut être complété).
  if (a.status === "brouillon") await (await import("./calendrier-candidatures")).verifierOuvert(a.establishmentId);
  // Dossier unique : les pièces déposées par l'élève sont jointes d'office au vœu (sans les pièces retournées).
  a = await attacherPieces(a);
  const missing = await missingDocuments(a);
  if (missing.length) { const { manquantes } = await piecesDeCandidature(a); throw new AppError(`Pièces manquantes : ${manquantes.map((m) => m.libelle).join(", ")}.`, 400, "pieces_manquantes"); }
  const [p] = await db.select().from(schema.programs).where(eq(schema.programs.id, a.programId));
  if (p.campuses.length > 1 && !a.campus) throw new AppError("Choisis ton campus avant d'envoyer ta candidature.", 400, "campus_requis");
  const [e] = await db.select().from(schema.establishments).where(eq(schema.establishments.id, a.establishmentId));

  if (a.status === "piece_demandee" && a.transmiseLe) {
    await db.update(schema.applications).set({ status: "en_verification", requestedDocuments: [] }).where(eq(schema.applications.id, id));
    await addEvent(id, "en_verification", student.id, "Pièces complémentaires déposées");
    await notifySchool(a.establishmentId, `Pièces complémentaires reçues · candidature ${a.number}`, `/etablissement/candidatures/${a.id}`);
    return { application: { ...a, status: "en_verification" as Status }, redirectUrl: null };
  }

  const corrige = a.status === "piece_demandee";
  await db.update(schema.applications).set({ requestedDocuments: [], submittedAt: a.submittedAt ?? new Date() }).where(eq(schema.applications.id, id));
  await audit(student.id, corrige ? "candidature_corrigee" : "candidature_envoyee", "application", id);
  // Frais de dossier non réglés : le vœu attend le paiement avant toute vérification.
  const { estCouvert, tarifs } = await import("./accompagnement");
  if (!(await estCouvert(student.id))) {
    await db.update(schema.applications).set({ status: "paiement_requis" }).where(eq(schema.applications.id, id));
    await addEvent(id, "paiement_requis", student.id, "Vœu envoyé : en attente des frais de dossier");
    const t = await tarifs();
    if (!opts.groupe) await notify(student.id, { kind: "candidature_envoyee", title: `Vœu ${a.number} enregistré : frais de dossier à régler`, body: `${p.title} · ${e.nom}\nRègle les frais de dossier (${t.traitement.toLocaleString("fr-FR")} F CFA, une seule fois pour tes ${t.voeux} vœux de l'année, non remboursables) : un conseiller Navigoal vérifiera ensuite ton dossier avant de le transmettre aux écoles.`, link: "/espace/accompagnement" });
    return { application: { ...a, status: "paiement_requis" as Status }, redirectUrl: null, paiementRequis: true };
  }
  await versVerification(id, student.id, corrige ? "Pièces corrigées déposées" : undefined, { corrige, eleve: student, programme: p.title, ecole: e.nom, silencieux: opts.groupe });
  return { application: { ...a, status: "verification_navigoal" as Status }, redirectUrl: null, paiementRequis: false };
}

/** Paiement des frais de dossier confirmé : tous les vœux qui l'attendaient passent en vérification (un seul message à l'équipe). */
export async function versVerificationApresPaiement(eleveId: string) {
  const attente = await db.select({ id: schema.applications.id, number: schema.applications.number }).from(schema.applications).where(and(eq(schema.applications.studentId, eleveId), eq(schema.applications.status, "paiement_requis")));
  for (const d of attente) await versVerification(d.id, null, "Frais de dossier réglés", { silencieux: true });
  if (!attente.length) return;
  const [u] = await db.select({ f: schema.users.firstName, l: schema.users.lastName }).from(schema.users).where(eq(schema.users.id, eleveId));
  await notifyEquipe(`Dossier à vérifier : ${u?.f ?? ""} ${u?.l ?? ""} (${attente.length} vœu${attente.length > 1 ? "x" : ""}, frais réglés)`, attente.map((d) => `n° ${d.number}`).join(", "), `/admin/candidatures/?q=${attente[0].number}`);
}

/** Le vœu passe en vérification par un conseiller Navigoal (après envoi par un élève couvert, ou après paiement). */
export async function versVerification(id: string, actorId: string | null, note?: string, ctx?: { corrige?: boolean; eleve?: Pick<User, "firstName" | "lastName">; programme?: string; ecole?: string; silencieux?: boolean }) {
  const [a] = await db.update(schema.applications).set({ status: "verification_navigoal" })
    .where(and(eq(schema.applications.id, id), inArray(schema.applications.status, ["brouillon", "piece_demandee", "paiement_requis"]), isNull(schema.applications.transmiseLe))).returning();
  if (!a) return null;
  await addEvent(id, "verification_navigoal", actorId, note);
  if (ctx?.silencieux) return a; // envoi groupé : un seul message pour toute la liste
  let { eleve, programme, ecole } = ctx ?? {};
  if (!eleve || !programme || !ecole) {
    const [r] = await db.select({ p: schema.programs.title, e: schema.establishments.nom, f: schema.users.firstName, l: schema.users.lastName }).from(schema.applications)
      .innerJoin(schema.programs, eq(schema.programs.id, schema.applications.programId)).innerJoin(schema.establishments, eq(schema.establishments.id, schema.applications.establishmentId))
      .innerJoin(schema.users, eq(schema.users.id, schema.applications.studentId)).where(eq(schema.applications.id, id));
    eleve = { firstName: r.f, lastName: r.l }; programme = r.p; ecole = r.e;
  }
  await notify(a.studentId, { kind: "candidature_envoyee", title: ctx?.corrige ? `Candidature ${a.number} : pièces corrigées reçues` : `Candidature ${a.number} en vérification`, body: `${programme} · ${ecole}\nUn conseiller Navigoal vérifie ton dossier avant de le transmettre à l'école. Tu seras prévenu·e de chaque étape.`, link: `/espace/candidatures/${id}` });
  await notifyEquipe(ctx?.corrige ? `Pièces corrigées · candidature ${a.number}` : `Dossier à vérifier · candidature ${a.number}`, `${eleve.firstName} ${eleve.lastName} · ${programme} · ${ecole}`, `/admin/candidatures/?q=${a.number}`, ctx?.corrige ? "correction" : "verification");
  return a;
}

/**
 * Dossier unique (décembre 2026) : pièces jointes d'office à un vœu. Pour chaque pièce exigée, on garde la pièce déjà
 * jointe si elle est utilisable, sinon la plus récente pièce de l'élève du bon type ; les pièces retournées sont retirées.
 */
export async function attacherPieces(a: typeof schema.applications.$inferSelect) {
  const { pieces } = await piecesDeCandidature(a);
  const mesDocs = await db.select({ id: schema.documents.id, type: schema.documents.type, scope: schema.documents.scope, status: schema.documents.status }).from(schema.documents)
    .where(eq(schema.documents.ownerId, a.studentId)).orderBy(desc(schema.documents.createdAt));
  const utilisables = mesDocs.filter((d) => d.status !== "refuse");
  const garde = a.documentIds.filter((id) => utilisables.some((d) => d.id === id));
  const ids = new Set(garde);
  for (const pc of pieces) {
    const ok = (d: { type: string; scope: string | null }) => d.type === pc.type && (pc.scope ? d.scope === pc.scope : true);
    const plusRecente = utilisables.find(ok);
    // Pièce redemandée (par l'équipe ou l'école) : la plus récente remplace celle qui était jointe.
    if (plusRecente && (a.requestedDocuments.includes(pc.code) || a.requestedDocuments.includes(pc.type))) {
      for (const d of utilisables) if (ok(d) && d.id !== plusRecente.id) ids.delete(d.id);
      ids.add(plusRecente.id); continue;
    }
    if (utilisables.some((d) => ids.has(d.id) && ok(d))) continue;
    if (plusRecente) ids.add(plusRecente.id);
  }
  const documentIds = [...ids];
  if (documentIds.length === a.documentIds.length && documentIds.every((x, i) => x === a.documentIds[i])) return a;
  const [u] = await db.update(schema.applications).set({ documentIds }).where(eq(schema.applications.id, a.id)).returning();
  return u;
}

/**
 * Soumission du dossier (liste de vœux clôturée) : tous les vœux en préparation partent ensemble, ou aucun.
 * Chaque vœu est d'abord contrôlé (campus, dates de l'école, pièces) ; un seul manque bloque l'envoi et il est signalé.
 * Puis la liste est clôturée pour l'année scolaire, et les frais de dossier sont demandés (ou le dossier part en
 * vérification si l'élève les a déjà réglés). Les vœux retournés par l'équipe repartent aussi en vérification.
 */
export async function envoyerListe(student: User) {
  const voeux = await db.select().from(schema.applications)
    .where(and(eq(schema.applications.studentId, student.id), inArray(schema.applications.status, ["brouillon", "piece_demandee"]), isNull(schema.applications.transmiseLe)));
  if (!voeux.length) throw new AppError("Ta liste de vœux est vide : ajoute au moins une formation.", 400, "liste_vide");
  await assertConsentIfMinor(student);
  const erreurs: { id: string; number: string; message: string }[] = [];
  const { verifierOuvert } = await import("./calendrier-candidatures");
  for (const v of voeux) {
    try {
      if (v.status === "brouillon") await verifierOuvert(v.establishmentId);
      const a = await attacherPieces(v);
      const { manquantes } = await piecesDeCandidature(a);
      if (manquantes.length) throw new AppError(`Pièces manquantes : ${manquantes.map((m) => m.libelle).join(", ")}.`);
      const [p] = await db.select({ campuses: schema.programs.campuses }).from(schema.programs).where(eq(schema.programs.id, v.programId));
      if (p.campuses.length > 1 && !v.campus) throw new AppError("Choisis le campus de ce vœu.");
    } catch (err) { erreurs.push({ id: v.id, number: v.number, message: err instanceof Error ? err.message : "Erreur" }); }
  }
  if (erreurs.length) return { envoyes: 0, erreurs, paiementRequis: false };
  let paiementRequis = false;
  for (const v of voeux) { const r = await submitApplication(student, v.id, { groupe: true }); if (r.paiementRequis) paiementRequis = true; }
  const { cloturerListe, tarifs } = await import("./accompagnement");
  if (voeux.some((v) => v.status === "brouillon")) await cloturerListe(student.id);
  const n = voeux.length, s = n > 1 ? "x" : "";
  if (paiementRequis) {
    const t = await tarifs();
    await notify(student.id, { kind: "candidature_envoyee", title: `Dossier soumis : ${n} vœu${s}, frais de dossier à régler`, body: `Règle les frais de dossier (${t.traitement.toLocaleString("fr-FR")} F CFA, une seule fois pour ta liste, non remboursables) puis dépose ta preuve de paiement : un conseiller Navigoal vérifiera ensuite ton dossier avant de l'envoyer à tes écoles.`, link: "/espace/accompagnement", channels: ["app", "email"] });
    await prevenirParents(student.id, { title: `${student.firstName} a soumis son dossier (${n} vœu${s}) : frais de dossier à régler`, link: "/parent/accompagnement" });
    const { alerterEquipe } = await import("./alertes-equipe");
    await alerterEquipe("candidature", { titre: `Nouvelle liste de vœux : ${student.firstName} ${student.lastName} (${n} vœu${s})`, texte: `Dossier soumis, frais de dossier en attente de paiement.\n${voeux.map((v) => `n° ${v.number}`).join(", ")}`, lien: `/admin/candidatures/?q=${voeux[0].number}` });
  } else {
    await notify(student.id, { kind: "candidature_envoyee", title: `Dossier en vérification : ${n} vœu${s}`, body: "Un conseiller Navigoal vérifie ton dossier avant de l'envoyer aux écoles de ta liste.", link: "/espace/candidatures" });
    await notifyEquipe(`Dossier à vérifier : ${student.firstName} ${student.lastName} (${n} vœu${s})`, voeux.map((v) => `n° ${v.number}`).join(", "), `/admin/candidatures/?q=${voeux[0].number}`, "candidature");
  }
  return { envoyes: n, erreurs: [], paiementRequis };
}

/** Retirer un vœu de la liste avant l'envoi (il ne compte plus dans les 10 vœux de l'année). */
export async function retirerVoeu(student: User, id: string) {
  const a = await ownApplication(student, id);
  if (a.status !== "brouillon" || a.submittedAt) throw new AppError("Ce vœu a déjà été envoyé : il ne peut plus être retiré de la liste.");
  await db.delete(schema.applicationEvents).where(eq(schema.applicationEvents.applicationId, id));
  await db.delete(schema.applications).where(eq(schema.applications.id, id));
  await audit(student.id, "voeu_retire", "application", id);
}

/**
 * Plusieurs admissions : l'élève choisit une seule école pour la suite (inscription, attestation). Ses autres vœux encore
 * ouverts sont retirés (désistement) et les écoles concernées prévenues.
 */
export async function choisirEcole(student: User, id: string) {
  const a = await ownApplication(student, id);
  if (a.status !== "acceptee") throw new AppError("Tu peux choisir seulement une école qui t'a accepté·e.");
  const deja = await db.select({ id: schema.applications.id }).from(schema.applications).where(and(eq(schema.applications.studentId, student.id), isNotNull(schema.applications.choisieLe)));
  if (deja.some((x) => x.id !== id)) throw new AppError("Tu as déjà choisi ton école pour cette année.", 400, "deja_choisie");
  if (a.choisieLe) return a;
  const [u] = await db.update(schema.applications).set({ choisieLe: new Date() }).where(eq(schema.applications.id, id)).returning();
  await addEvent(id, "acceptee", student.id, "Le candidat a choisi cette école pour la suite de ses démarches");
  const [ecole] = await db.select({ nom: schema.establishments.nom }).from(schema.establishments).where(eq(schema.establishments.id, a.establishmentId));
  const autres = await db.select().from(schema.applications).where(and(eq(schema.applications.studentId, student.id), sql`${schema.applications.id} <> ${id}`, sql`${schema.applications.status} not in ('refusee','desistee')`));
  for (const o of autres) {
    await db.update(schema.applications).set({ status: "desistee" }).where(eq(schema.applications.id, o.id));
    await addEvent(o.id, "desistee", student.id, "Le candidat a choisi un autre établissement");
    if (o.transmiseLe) await notifySchool(o.establishmentId, `Candidature ${o.number} : le candidat a choisi un autre établissement`, `/etablissement/candidatures/${o.id}`);
  }
  await notifySchool(a.establishmentId, `Candidature ${a.number} : le candidat a choisi votre école`, `/etablissement/candidatures/${id}`);
  await prevenirParents(student.id, { title: `${student.firstName} a choisi ${ecole?.nom ?? "son école"}`, body: "La suite : inscription et attestation de l'école.", link: `/parent/candidatures/${id}` });
  await audit(student.id, "ecole_choisie", "application", id, { retires: autres.map((o) => o.id) });
  const { alerterEquipe } = await import("./alertes-equipe");
  await alerterEquipe("choix", { titre: `${student.firstName} ${student.lastName} a choisi ${ecole?.nom ?? "son école"}`, texte: `Candidature n° ${a.number}. Les autres vœux ouverts ont été retirés ; l'école doit maintenant déposer l'attestation.`, lien: `/admin/candidatures/?q=${a.number}` });
  return u;
}

/** L'école choisie dépose l'attestation de pré-inscription ou d'inscription (PDF ou image), visible par l'élève et ses parents. */
export async function deposerAttestation(user: User, id: string, nature: string, f: { name: string; bytes: Uint8Array }) {
  const [a] = await db.select().from(schema.applications).where(eq(schema.applications.id, id));
  if (!a || !a.transmiseLe) throw notFound("Candidature");
  await assertMember(user, a.establishmentId);
  if (a.status !== "acceptee" || !a.choisieLe) throw new AppError("L'attestation se dépose pour un candidat admis qui a choisi votre école.");
  const n = nature === "inscription" ? "inscription" : "preinscription";
  const [e] = await db.select({ nom: schema.establishments.nom, sigle: schema.establishments.sigle }).from(schema.establishments).where(eq(schema.establishments.id, a.establishmentId));
  const libelle = `Attestation ${n === "inscription" ? "d'inscription" : "de pré-inscription"} · ${e.sigle}`;
  const { uploadDocument } = await import("./documents");
  const d = await uploadDocument({ id: a.studentId } as User, "attestation_admission", { name: f.name, bytes: f.bytes, label: libelle });
  await db.update(schema.documents).set({ status: "valide" }).where(eq(schema.documents.id, d.id));
  const attestation = { documentId: d.id, nature: n as "inscription" | "preinscription", le: new Date().toISOString() };
  await db.update(schema.applications).set({ attestation }).where(eq(schema.applications.id, id));
  await audit(user.id, "attestation_deposee", "application", id, { nature: n, documentId: d.id });
  await notify(a.studentId, { kind: "statut_candidature", title: `${libelle} disponible`, body: `${e.nom} a déposé ton attestation : télécharge-la depuis ta candidature.`, link: `/espace/candidatures/${id}`, channels: ["app", "email", "sms"] });
  await prevenirParents(a.studentId, { title: `${libelle} disponible pour votre enfant`, link: `/parent/candidatures/${id}` });
  return { attestation };
}

/** Frais de dossier réglés et toutes les écoles ont refusé : l'élève et ses parents sont invités à voir un conseiller (sans frais). */
async function inviterSiToutRefuse(studentId: string) {
  const rows = await db.select({ s: schema.applications.status }).from(schema.applications).where(and(eq(schema.applications.studentId, studentId), isNotNull(schema.applications.transmiseLe)));
  if (!rows.length || !rows.every((r) => r.s === "refusee" || r.s === "desistee") || !rows.some((r) => r.s === "refusee")) return;
  const { estCouvert } = await import("./accompagnement");
  if (!(await estCouvert(studentId))) return;
  const title = "Aucune admission pour le moment : un conseiller Navigoal peut t'aider";
  await notify(studentId, { kind: "conseiller", title, body: "Toutes tes écoles ont répondu par la négative. Prends rendez-vous, sans frais, avec un conseiller Navigoal pour trouver d'autres formations ou écoles et repartir.", link: "/espace/conseiller?sujet=refus", channels: ["app", "email", "sms"] });
  await prevenirParents(studentId, { title: "Aucune admission pour votre enfant : un conseiller Navigoal peut vous aider", link: "/parent/conseiller?sujet=refus", channels: ["app", "email"] });
}

/** Équipe Navigoal : administrateurs (vérification des dossiers). */
async function notifyEquipe(title: string, body: string, link: string, evt: import("./alertes-equipe").Evenement = "verification") {
  const admins = await db.select({ id: schema.users.id }).from(schema.users).where(and(eq(schema.users.role, "admin"), eq(schema.users.status, "actif")));
  for (const u of admins) await notify(u.id, { kind: "verification_dossier", title, body, link });
  // Adresses de l'équipe (réglées dans /admin/accompagnement), sans doublon avec les comptes administrateurs.
  const { alerterEquipe } = await import("./alertes-equipe");
  await alerterEquipe(evt, { titre: title, texte: body, lien: link }, { adminsPrevenus: true });
}

async function prevenirParents(studentId: string, n: { title: string; body?: string; link: string; channels?: ("app" | "email" | "sms")[] }) {
  const parents = await db.select({ p: schema.guardianships.parentId }).from(schema.guardianships).where(and(eq(schema.guardianships.childId, studentId), eq(schema.guardianships.status, "actif")));
  for (const x of parents) if (x.p) await notify(x.p, { kind: "statut_candidature", ...n });
}

/** Transmission à l'école (dossier vérifié et frais réglés). */
export async function transmettre(id: string, actorId: string | null, note?: string) {
  const [a] = await db.update(schema.applications).set({ status: "soumise", transmiseLe: new Date() })
    .where(and(eq(schema.applications.id, id), inArray(schema.applications.status, ["verification_navigoal", "paiement_requis"]))).returning();
  if (!a) return null;
  await addEvent(id, "soumise", actorId, note ?? "Dossier transmis à l'école");
  const [r] = await db.select({ p: schema.programs.title, e: schema.establishments.nom }).from(schema.programs).innerJoin(schema.establishments, eq(schema.establishments.id, schema.programs.establishmentId)).where(eq(schema.programs.id, a.programId));
  const title = `Candidature ${a.number} transmise à ${r.e}`;
  await notify(a.studentId, { kind: "statut_candidature", title, body: `${r.p}\nTon dossier a été vérifié par l'équipe Navigoal et envoyé à l'école.`, link: `/espace/candidatures/${id}`, channels: ["app", "email", "sms"] });
  await prevenirParents(a.studentId, { title, link: `/parent/candidatures/${id}` });
  await notifySchool(a.establishmentId, `Nouvelle candidature ${a.number} · ${r.p}`, `/etablissement/candidatures/${a.id}`);
  return a;
}

/**
 * Équipe Navigoal : dossier conforme. Il part à l'école si l'élève est couvert (frais de traitement ou pack),
 * sinon le paiement lui est demandé (et à ses parents).
 */
export async function dossierConforme(admin: User, id: string) {
  if (admin.role !== "admin") throw forbidden();
  const [a] = await db.select().from(schema.applications).where(eq(schema.applications.id, id));
  if (!a) throw notFound("Candidature");
  if (a.status !== "verification_navigoal") throw new AppError("Ce dossier n'est pas en vérification par l'équipe Navigoal.");
  // Dossier unique : tous les vœux de l'élève en vérification partent ensemble, chacun vers son école.
  const voeux = await db.select().from(schema.applications).where(and(eq(schema.applications.studentId, a.studentId), eq(schema.applications.status, "verification_navigoal"), isNull(schema.applications.transmiseLe)));
  for (const v of voeux) {
    const { manquantes } = await piecesDeCandidature(v);
    if (manquantes.length) throw new AppError(`Vœu n° ${v.number} : pièces manquantes ou retournées (${manquantes.map((m) => m.libelle).join(", ")}).`);
  }
  const docIds = [...new Set(voeux.flatMap((v) => v.documentIds))];
  if (docIds.length) await db.update(schema.documents).set({ status: "valide" }).where(and(inArray(schema.documents.id, docIds), eq(schema.documents.status, "depose")));
  await audit(admin.id, "dossier_conforme", "application", id, { voeux: voeux.map((v) => v.id) });
  const { estCouvert } = await import("./accompagnement");
  if (!(await estCouvert(a.studentId))) {
    // Cas limite (frais annulés entre-temps) : le dossier repasse en attente de paiement.
    for (const v of voeux) {
      await db.update(schema.applications).set({ status: "paiement_requis" }).where(eq(schema.applications.id, v.id));
      await addEvent(v.id, "paiement_requis", admin.id, "Dossier vérifié : frais de dossier non réglés");
    }
    return { statut: "paiement_requis" as const, transmis: 0 };
  }
  let application = null;
  for (const v of voeux) { const t = await transmettre(v.id, admin.id, "Dossier vérifié et complet : transmis à l'école"); if (v.id === id) application = t; }
  return { statut: "soumise" as const, application, transmis: voeux.length };
}

export const retourSchema = z.object({
  pieces: z.array(z.object({ documentId: z.string().max(40), motif: z.string().trim().min(5, "Expliquez à l'élève ce qui ne va pas (5 caractères au moins).").max(1000) })).max(30).default([]),
  manquantes: z.array(z.enum(schema.documentTypeEnum.enumValues)).max(20).default([]),
  note: z.string().trim().max(2000).optional(),
});

/** Équipe Navigoal : retourner des pièces non conformes (avec un motif chacune) et/ou demander des pièces manquantes. */
export async function retournerPieces(admin: User, id: string, raw: z.input<typeof retourSchema>) {
  if (admin.role !== "admin") throw forbidden();
  const i = retourSchema.parse(raw);
  if (!i.pieces.length && !i.manquantes.length) throw new AppError("Choisissez au moins une pièce à retourner ou à demander.");
  const [a] = await db.select().from(schema.applications).where(eq(schema.applications.id, id));
  if (!a) throw notFound("Candidature");
  if (a.transmiseLe) throw new AppError("Ce dossier est déjà chez l'école : passez par « Demander une pièce » au nom de l'école.");
  if (!["verification_navigoal", "paiement_requis"].includes(a.status)) throw new AppError("Ce dossier n'est pas en vérification par l'équipe Navigoal.");
  if (i.pieces.some((p) => !a.documentIds.includes(p.documentId))) throw new AppError("Cette pièce n'appartient pas à ce dossier.");
  const { retournerDocument } = await import("./documents");
  const retours: (typeof schema.documents.$inferSelect)[] = [];
  for (const p of i.pieces) retours.push(await retournerDocument(admin, p.documentId, p.motif));
  const types = [...new Set([...retours.map((d) => d.type), ...i.manquantes])];
  await db.update(schema.applications).set({ status: "piece_demandee", requestedDocuments: types }).where(eq(schema.applications.id, id));
  // Dossier unique : les autres vœux de l'élève encore chez l'équipe repassent aussi en correction.
  const autres = await db.select().from(schema.applications).where(and(eq(schema.applications.studentId, a.studentId), sql`${schema.applications.id} <> ${id}`, inArray(schema.applications.status, ["verification_navigoal", "paiement_requis"]), isNull(schema.applications.transmiseLe)));
  for (const o of autres) {
    const t = [...new Set([...retours.filter((d) => o.documentIds.includes(d.id)).map((d) => d.type), ...i.manquantes])];
    if (!t.length && o.status === "paiement_requis") continue;
    await db.update(schema.applications).set({ status: "piece_demandee", requestedDocuments: t }).where(eq(schema.applications.id, o.id));
    await addEvent(o.id, "piece_demandee", admin.id, "Dossier à corriger (pièces communes à tous les vœux)");
  }
  const { DOC_LABEL } = await import("./documents");
  const lignes = [...retours.map((d) => `• ${d.label ?? DOC_LABEL[d.type]} : ${d.motifRetour}`), ...i.manquantes.filter((t) => !retours.some((d) => d.type === t)).map((t) => `• ${DOC_LABEL[t]} : pièce manquante`)];
  const note = [i.note, ...lignes].filter(Boolean).join("\n");
  await addEvent(id, "piece_demandee", admin.id, note);
  await audit(admin.id, "pieces_retournees", "application", id, { retours: retours.map((d) => d.id), manquantes: i.manquantes });
  const title = `Candidature ${a.number} : ${retours.length ? "pièces à corriger" : "pièces à ajouter"}`;
  await notify(a.studentId, { kind: "statut_candidature", title, body: `L'équipe Navigoal a vérifié ton dossier :\n${note}`, link: "/espace/dossier", channels: ["app", "email", "sms"] });
  await prevenirParents(a.studentId, { title: `Candidature ${a.number} de votre enfant : pièces à corriger`, body: note, link: `/parent/candidatures/${id}` });
  return { statut: "piece_demandee" as const, retours: retours.length };
}

export async function onApplicationFeePaid(applicationId: string) {
  const [a] = await db.update(schema.applications).set({ status: "paiement_confirme" }).where(and(eq(schema.applications.id, applicationId), eq(schema.applications.status, "soumise"))).returning();
  if (a) await addEvent(a.id, "paiement_confirme", null, "Frais de dossier réglés");
}

export async function notifySchool(establishmentId: string, title: string, link: string) {
  const members = await db.select({ u: schema.establishmentMembers.userId }).from(schema.establishmentMembers)
    .innerJoin(schema.users, eq(schema.users.id, schema.establishmentMembers.userId))
    .where(and(eq(schema.establishmentMembers.establishmentId, establishmentId), eq(schema.users.status, "actif")));
  for (const m of members) await notify(m.u, { kind: "candidature_ecole", title, link });
}

export async function withdraw(student: User, id: string) {
  const a = await ownApplication(student, id);
  if (["refusee", "desistee"].includes(a.status)) throw new AppError("Cette candidature est déjà close.");
  await db.update(schema.applications).set({ status: "desistee" }).where(eq(schema.applications.id, id));
  await addEvent(id, "desistee", student.id);
}

/** Vue détaillée : étudiant propriétaire, parent lié, établissement destinataire, admin. */
export async function getApplication(viewer: User, id: string) {
  const [row] = await db.select({ a: schema.applications, p: schema.programs, e: schema.establishments, s: schema.users }).from(schema.applications)
    .innerJoin(schema.programs, eq(schema.programs.id, schema.applications.programId))
    .innerJoin(schema.establishments, eq(schema.establishments.id, schema.applications.establishmentId))
    .innerJoin(schema.users, eq(schema.users.id, schema.applications.studentId))
    .where(eq(schema.applications.id, id));
  if (!row) throw notFound("Candidature");
  const ok = viewer.role === "admin" || viewer.id === row.a.studentId || (viewer.role === "parent" && (await isGuardianOf(viewer.id, row.a.studentId)))
    || (viewer.role === "etablissement" && (await assertMember(viewer, row.a.establishmentId).then(() => true, () => false)));
  if (!ok) throw forbidden();
  if (viewer.role === "etablissement" && !row.a.transmiseLe) throw notFound("Candidature");
  const events = await db.select().from(schema.applicationEvents).where(eq(schema.applicationEvents.applicationId, id)).orderBy(schema.applicationEvents.createdAt);
  const docs = row.a.documentIds.length ? await db.select().from(schema.documents).where(inArray(schema.documents.id, row.a.documentIds)) : [];
  const { passwordHash: _h, totpSecret: _t, ...student } = row.s;
  const { pieces, manquantes } = await piecesDeCandidature(row.a);
  return { application: row.a, program: row.p, establishment: row.e, student, events, documents: docs, missing: manquantes.map((m) => m.code), pieces, fiche: ficheDe(row.e) };
}

export async function listForStudent(studentId: string) {
  const rows = await db.select({ a: schema.applications, p: schema.programs, e: schema.establishments }).from(schema.applications)
    .innerJoin(schema.programs, eq(schema.programs.id, schema.applications.programId))
    .innerJoin(schema.establishments, eq(schema.establishments.id, schema.applications.establishmentId))
    .where(eq(schema.applications.studentId, studentId)).orderBy(desc(schema.applications.updatedAt));
  // Vœux en préparation : dates de candidature de l'école (« À envoyer avant le … »).
  const { etatsEcoles } = await import("./calendrier-candidatures");
  const cal = await etatsEcoles(rows.filter((r) => r.a.status === "brouillon").map((r) => r.e.id));
  return rows.map((r) => ({ ...r, cal: r.a.status === "brouillon" ? cal[r.e.id] ?? null : null }));
}

export async function listForEstablishment(user: User, establishmentId: string, f: { status?: Status; programId?: string; q?: string; pays?: string } = {}) {
  await assertMember(user, establishmentId);
  return db.select({ a: schema.applications, p: schema.programs, s: { id: schema.users.id, firstName: schema.users.firstName, lastName: schema.users.lastName, country: schema.users.country, city: schema.users.city, email: schema.users.email, phone: schema.users.phone } })
    .from(schema.applications)
    .innerJoin(schema.programs, eq(schema.programs.id, schema.applications.programId))
    .innerJoin(schema.users, eq(schema.users.id, schema.applications.studentId))
    .where(and(eq(schema.applications.establishmentId, establishmentId), isNotNull(schema.applications.transmiseLe),
      f.status ? eq(schema.applications.status, f.status) : undefined, f.programId ? eq(schema.applications.programId, f.programId) : undefined,
      f.pays ? eq(schema.users.country, f.pays) : undefined,
      f.q ? or(ilike(schema.users.lastName, `%${f.q}%`), ilike(schema.users.firstName, `%${f.q}%`), ilike(schema.applications.number, `%${f.q}%`)) : undefined))
    .orderBy(desc(schema.applications.submittedAt));
}

export const decisionSchema = z.object({ status: z.enum(schema.applicationStatusEnum.enumValues), note: z.string().max(2000).optional(), requestedDocuments: z.array(z.enum(schema.documentTypeEnum.enumValues)).optional() });

export async function changeStatus(user: User, id: string, raw: z.input<typeof decisionSchema>) {
  const i = decisionSchema.parse(raw);
  const [a] = await db.select().from(schema.applications).where(eq(schema.applications.id, id));
  if (!a) throw notFound("Candidature");
  await assertMember(user, a.establishmentId);
  // Avant transmission, le dossier est entre les mains de l'équipe Navigoal (vérification, paiement) : l'école ne le voit pas.
  if (!a.transmiseLe) { if (user.role !== "admin") throw notFound("Candidature"); throw new AppError("Ce dossier n'est pas encore transmis à l'école : utilisez « Dossier conforme » ou « Retourner des pièces ».", 409); }
  if (!(SCHOOL_TRANSITIONS[a.status] ?? []).includes(i.status) && user.role !== "admin") throw new AppError(`Passage de « ${STATUS_LABEL[a.status]} » à « ${STATUS_LABEL[i.status]} » non autorisé.`);
  // Relais Navigoal : une décision d'admission par l'équipe seulement pour une école en mode accompagné.
  const [ecole] = await db.select({ nom: schema.establishments.nom, assisted: schema.establishments.assisted }).from(schema.establishments).where(eq(schema.establishments.id, a.establishmentId));
  if (user.role === "admin" && ["acceptee", "refusee", "liste_attente"].includes(i.status) && !ecole?.assisted)
    throw new AppError(`Décision « ${STATUS_LABEL[i.status]} » réservée à l'école : activez d'abord le mode accompagné pour cet établissement.`, 403, "accompagnement_requis");
  if (i.status === "piece_demandee" && !i.requestedDocuments?.length) throw new AppError("Précisez la ou les pièces demandées.");
  const final = ["acceptee", "refusee"].includes(i.status);
  await db.update(schema.applications).set({ status: i.status, decisionNote: i.note ?? a.decisionNote, requestedDocuments: i.requestedDocuments ?? a.requestedDocuments, decidedAt: final ? new Date() : a.decidedAt }).where(eq(schema.applications.id, id));
  await addEvent(id, i.status, user.id, i.note);
  await audit(user.id, "statut_candidature", "application", id, { from: a.status, to: i.status });
  const msg = i.status === "acceptee" ? "Félicitations, vous êtes admis·e ! Découvrez les logements Navilease proches de votre école."
    : i.status === "piece_demandee" ? "L'établissement demande une pièce complémentaire." : i.note;
  const title = `Candidature ${a.number} : ${STATUS_LABEL[i.status]}`;
  await notify(a.studentId, { kind: "statut_candidature", title, body: msg ?? undefined, link: `/espace/candidatures/${id}`, channels: final || i.status === "piece_demandee" ? ["app", "email", "sms"] : ["app", "email"] });
  const parents = await db.select({ p: schema.guardianships.parentId }).from(schema.guardianships).where(and(eq(schema.guardianships.childId, a.studentId), eq(schema.guardianships.status, "actif")));
  for (const p of parents) if (p.p) await notify(p.p, { kind: "statut_candidature", title, link: `/parent/candidatures/${id}` });
  if (i.status === "refusee") await inviterSiToutRefuse(a.studentId);
  // L'école est prévenue de chaque action de l'équipe Navigoal sur ses dossiers.
  if (user.role === "admin") await notifySchool(a.establishmentId, `Équipe Navigoal · candidature ${a.number} passée à « ${STATUS_LABEL[i.status]} »`, `/etablissement/candidatures/${id}`);
}

export function toCsv(rows: Awaited<ReturnType<typeof listForEstablishment>>) {
  // Une cellule commençant par = + - @ serait exécutée comme formule par Excel : on la préfixe d'une apostrophe.
  const esc = (v: unknown) => { const t = String(v ?? ""); return `"${(/^[=+\-@\t\r]/.test(t) ? `'${t}` : t).replace(/"/g, '""')}"`; };
  const head = ["Numéro", "Nom", "Prénom", "Pays", "Ville", "E-mail", "Téléphone", "Formation", "Statut", "Envoyée le"];
  return [head.join(";"), ...rows.map((r) => [r.a.number, r.s.lastName, r.s.firstName, r.s.country, r.s.city, r.s.email, r.s.phone, r.p.title, STATUS_LABEL[r.a.status], r.a.submittedAt?.toISOString().slice(0, 10)].map(esc).join(";"))].join("\n");
}

