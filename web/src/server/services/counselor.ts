import { and, asc, desc, eq, isNull, ne, or } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "../db";
import { AppError, forbidden, notFound } from "../lib/errors";
import { findOrCreateConversation } from "./messaging";
import { lieuTexte, lieuxActifs } from "./lieux-rendez-vous";
import { notify } from "./notifications";

type User = typeof schema.users.$inferSelect;
export const appointmentSchema = z.object({ topic: z.string().trim().min(3).max(300), preferredAt: z.coerce.date().optional(), channel: z.enum(["visio", "telephone", "whatsapp", "presentiel"]).default("visio"), lieuId: z.string().trim().max(40).optional(), notes: z.string().max(2000).optional(), moyen: z.string().trim().max(30).optional(), telephone: z.string().trim().max(30).optional(), objet: z.enum(["conseil", "navitravel", "pack", "refus"]).default("conseil") });
/** Sujet d'un rendez-vous pour découvrir les packs d'accompagnement (gratuit). */
export const SUJET_PACKS = "Packs d'accompagnement";
/** Sujet proposé à un élève qui a réglé ses frais de dossier et n'a reçu que des refus (gratuit). */
export const SUJET_REFUS = "Aucune admission : trouver une solution";
export const CANAUX: Record<string, string> = { visio: "visio", telephone: "téléphone", whatsapp: "WhatsApp", presentiel: "en présentiel" };

/**
 * Prix d'un rendez-vous pour ce compte (décembre 2026) : payant au tarif réglé par l'administrateur, sans frais avec un
 * pack Médium ou Premium (celui de l'élève, ou d'un de ses enfants pour un parent).
 */
export async function tarifRdv(user: User) {
  const { tarifs, rdvInclus } = await import("./accompagnement");
  const t = await tarifs();
  let inclus = ["eleve", "etudiant"].includes(user.role) ? await rdvInclus(user.id) : null;
  if (!inclus && user.role === "parent") {
    const kids = await db.select({ c: schema.guardianships.childId }).from(schema.guardianships).where(and(eq(schema.guardianships.parentId, user.id), eq(schema.guardianships.status, "actif")));
    for (const k of kids) if (k.c && (inclus = await rdvInclus(k.c))) break;
  }
  return { prix: inclus ? 0 : t.rdv.prix, prixNormal: t.rdv.prix, dureeMin: t.rdv.dureeMin, devise: t.devise, inclus };
}

async function refusePartout(user: User) {
  const ids = [user.id];
  if (user.role === "parent") ids.push(...(await db.select({ c: schema.guardianships.childId }).from(schema.guardianships).where(and(eq(schema.guardianships.parentId, user.id), eq(schema.guardianships.status, "actif")))).map((k) => k.c).filter((c): c is string => !!c));
  for (const id of ids) {
    const rows = await db.select({ s: schema.applications.status, t: schema.applications.transmiseLe }).from(schema.applications).where(eq(schema.applications.studentId, id));
    const envoyes = rows.filter((r) => r.t);
    if (envoyes.length && envoyes.some((r) => r.s === "refusee") && envoyes.every((r) => r.s === "refusee" || r.s === "desistee")) return true;
  }
  return false;
}

export async function requestAppointment(student: User, raw: z.input<typeof appointmentSchema>) {
  if (!["eleve", "etudiant", "parent"].includes(student.role)) throw forbidden();
  const { lieuId, moyen, telephone, objet, ...i } = appointmentSchema.parse(raw);
  // Demande de devis NaviTravel : sans frais (ce n'est pas une séance de conseil d'orientation).
  if (objet === "navitravel" && !i.topic.startsWith("NaviTravel")) throw new AppError("Demande NaviTravel invalide.");
  if (objet === "pack" && !i.topic.startsWith(SUJET_PACKS)) throw new AppError("Demande de rendez-vous « packs » invalide.");
  if (objet === "refus") {
    if (!i.topic.startsWith(SUJET_REFUS)) throw new AppError("Demande de rendez-vous invalide.");
    // Sans frais seulement pour l'élève (ou le parent d'un élève) dont toutes les candidatures transmises ont été refusées.
    if (!(await refusePartout(student))) throw new AppError("Ce rendez-vous sans frais est réservé aux élèves qui n'ont reçu que des refus.", 403, "refus_requis");
  }
  let lieu: typeof schema.appointments.$inferInsert["lieu"] = null;
  if (i.channel === "presentiel") {
    const lieux = await lieuxActifs();
    const l = lieux.find((x) => x.id === lieuId) ?? (lieux.length === 1 && !lieuId ? lieux[0] : undefined);
    if (!l) throw new AppError(lieux.length ? "Choisis le lieu du rendez-vous." : "Les rendez-vous en présentiel ne sont pas proposés pour le moment.");
    lieu = l;
  }
  // Devis NaviTravel et présentation des packs : sans frais (ce ne sont pas des séances de conseil d'orientation).
  const t = objet === "navitravel" || objet === "pack" || objet === "refus" ? { prix: 0, devise: "XAF", inclus: null, dureeMin: 0 } : await tarifRdv(student);
  if (t.prix > 0 && !moyen) throw new AppError("Choisis un moyen de paiement pour réserver ton rendez-vous.", 400, "paiement_requis");
  const [a] = await db.insert(schema.appointments).values({ studentId: student.id, ...i, lieu, prix: t.prix, devise: t.devise, inclusPack: t.inclus, status: t.prix > 0 ? "paiement_requis" : "demande" }).returning();
  if (t.prix > 0) {
    const { initiatePayment } = await import("./payments");
    try {
      const r = await initiatePayment(student, { kind: "rdv_conseiller", amount: t.prix, currency: t.devise, method: moyen!, telephone: telephone ?? null, description: `Rendez-vous conseiller d'orientation (${t.dureeMin} min) · ${i.topic}`, meta: { appointmentId: a.id } });
      return { ...a, redirectUrl: r.redirectUrl, reference: r.payment.reference };
    } catch (e) {
      await db.delete(schema.appointments).where(eq(schema.appointments.id, a.id));
      throw e;
    }
  }
  await prevenirDemande(student, a);
  return { ...a, redirectUrl: null };
}

/** Demande transmise à l'équipe (gratuite, ou payée) + accusé de réception à l'élève. */
async function prevenirDemande(student: Pick<User, "id" | "firstName" | "lastName" | "role">, a: typeof schema.appointments.$inferSelect) {
  // Conseillers et administrateurs : sans compte conseiller, une demande ne doit jamais rester sans personne de prévenu.
  const equipe = await db.select({ id: schema.users.id }).from(schema.users).where(or(eq(schema.users.role, "conseiller"), eq(schema.users.role, "admin")));
  const qui = `${student.firstName} ${student.lastName}`.trim();
  const souhait = a.preferredAt ? `Souhaité le ${a.preferredAt.toLocaleString("fr-FR", { timeZone: "Africa/Libreville", dateStyle: "full", timeStyle: "short" })} (heure de Libreville)` : null;
  const reglement = a.prix ? `Payé : ${a.prix.toLocaleString("fr-FR")} F CFA` : a.inclusPack ? `Inclus dans le pack ${a.inclusPack === "premium" ? "Premium" : "Médium"}` : null;
  const body = [`${qui} · ${CANAUX[a.channel]}`, a.lieu ? lieuTexte(a.lieu) : null, souhait, reglement].filter(Boolean).join("\n");
  for (const c of equipe) await notify(c.id, { kind: "rdv", title: `Demande de rendez-vous : ${a.topic}`, body, link: "/conseiller" });
  const { alerterEquipe } = await import("./alertes-equipe");
  await alerterEquipe("rendez_vous", { titre: `Demande de rendez-vous : ${a.topic}`, texte: body, lien: "/conseiller" }, { adminsPrevenus: true });
  // Accusé de réception : l'élève sait que sa demande est arrivée et qu'une confirmation suivra.
  const espace = student.role === "parent" ? "/parent/conseiller" : "/espace/conseiller";
  await notify(a.studentId, { kind: "rdv", title: "Demande de rendez-vous reçue", body: `« ${a.topic} » · ${CANAUX[a.channel]}${souhait ? `\n${souhait}` : ""}\nUn conseiller te confirme la date et l'heure très vite, par notification, e-mail et SMS.`, link: espace });
}

/** Paiement du rendez-vous confirmé : la demande part aux conseillers. */
export async function onRdvPaye(appointmentId: string) {
  const [a] = await db.update(schema.appointments).set({ status: "demande" }).where(and(eq(schema.appointments.id, appointmentId), eq(schema.appointments.status, "paiement_requis"))).returning();
  if (!a) return;
  const [u] = await db.select().from(schema.users).where(eq(schema.users.id, a.studentId));
  if (u) await prevenirDemande(u, a);
}

export async function listAppointments(user: User) {
  // Un administrateur voit tous les rendez-vous ; un conseiller, les siens et les demandes non attribuées.
  if (user.role === "conseiller" || user.role === "admin") return db.select({ a: schema.appointments, s: { id: schema.users.id, firstName: schema.users.firstName, lastName: schema.users.lastName, country: schema.users.country } }).from(schema.appointments).innerJoin(schema.users, eq(schema.users.id, schema.appointments.studentId)).where(and(ne(schema.appointments.status, "paiement_requis"), user.role === "admin" ? undefined : or(eq(schema.appointments.counselorId, user.id), isNull(schema.appointments.counselorId)))).orderBy(asc(schema.appointments.preferredAt));
  return db.select({ a: schema.appointments, s: { id: schema.users.id, firstName: schema.users.firstName, lastName: schema.users.lastName, country: schema.users.country } }).from(schema.appointments).innerJoin(schema.users, eq(schema.users.id, schema.appointments.studentId)).where(eq(schema.appointments.studentId, user.id)).orderBy(desc(schema.appointments.createdAt));
}

export async function scheduleAppointment(counselor: User, id: string, scheduledAt: Date, notes?: string) {
  if (counselor.role !== "conseiller" && counselor.role !== "admin") throw forbidden();
  if (Number.isNaN(scheduledAt.getTime())) throw new AppError("Indiquez une date et une heure valides.");
  const [a] = await db.update(schema.appointments).set({ counselorId: counselor.id, scheduledAt, status: "confirme", notes: notes ?? null }).where(and(eq(schema.appointments.id, id), eq(schema.appointments.status, "demande"))).returning();
  if (!a) throw new AppError("Rendez-vous déjà traité ou introuvable.");
  await findOrCreateConversation(`Conseil d'orientation · ${a.topic}`, [a.studentId, counselor.id], { kind: "conseil", id: a.id });
  const quand = scheduledAt.toLocaleString("fr-FR", { timeZone: "Africa/Libreville", dateStyle: "full", timeStyle: "short" });
  const ou = a.channel === "presentiel" && a.lieu ? `\nLieu : ${lieuTexte(a.lieu)}${a.lieu.horaires ? `\nHoraires : ${a.lieu.horaires}` : ""}${a.lieu.consignes ? `\n${a.lieu.consignes}` : ""}` : "";
  const [eleve] = await db.select({ role: schema.users.role, prenom: schema.users.firstName }).from(schema.users).where(eq(schema.users.id, a.studentId));
  const title = a.channel === "presentiel" ? "Rendez-vous en présentiel confirmé avec un conseiller" : "Rendez-vous confirmé avec un conseiller";
  const body = `${quand} (heure de Libreville) · ${CANAUX[a.channel]}${ou}${notes ? `\n${notes}` : ""}`;
  // SMS avec la date et l'heure : un titre seul ne suffit pas à quelqu'un qui n'a pas d'e-mail.
  const sms = `Navigoal : rendez-vous conseiller confirmé le ${quand} (heure de Libreville), ${CANAUX[a.channel]}${a.channel === "presentiel" && a.lieu ? `, ${lieuTexte(a.lieu)}` : ""}.`;
  await notify(a.studentId, { kind: "rdv", title, body, sms, link: eleve?.role === "parent" ? "/parent/conseiller" : "/espace/conseiller", channels: ["app", "email", "sms"] });
  // Parents d'un élève : ils sont prévenus du rendez-vous de leur enfant.
  if (eleve && eleve.role !== "parent") {
    const parents = await db.select({ p: schema.guardianships.parentId }).from(schema.guardianships).where(and(eq(schema.guardianships.childId, a.studentId), eq(schema.guardianships.status, "actif")));
    for (const p of parents) if (p.p) await notify(p.p, { kind: "rdv", title: `${eleve.prenom} : ${title.charAt(0).toLowerCase()}${title.slice(1)}`, body, link: "/parent/conseiller" });
  }
  return a;
}

export async function closeAppointment(user: User, id: string, status: "termine" | "annule") {
  const [a] = await db.select().from(schema.appointments).where(eq(schema.appointments.id, id));
  if (!a) throw notFound("Rendez-vous");
  const unassigned = !a.counselorId && user.role === "conseiller"; // un conseiller peut décliner une demande non attribuée
  if (a.studentId !== user.id && a.counselorId !== user.id && !unassigned && user.role !== "admin") throw forbidden();
  await db.update(schema.appointments).set({ status }).where(eq(schema.appointments.id, id));
}
