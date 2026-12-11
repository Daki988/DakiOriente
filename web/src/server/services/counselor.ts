import { and, asc, desc, eq, isNull, or } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "../db";
import { AppError, forbidden, notFound } from "../lib/errors";
import { findOrCreateConversation } from "./messaging";
import { lieuTexte, lieuxActifs } from "./lieux-rendez-vous";
import { notify } from "./notifications";

type User = typeof schema.users.$inferSelect;
export const appointmentSchema = z.object({ topic: z.string().trim().min(3).max(300), preferredAt: z.coerce.date().optional(), channel: z.enum(["visio", "telephone", "whatsapp", "presentiel"]).default("visio"), lieuId: z.string().trim().max(40).optional(), notes: z.string().max(2000).optional() });
export const CANAUX: Record<string, string> = { visio: "visio", telephone: "téléphone", whatsapp: "WhatsApp", presentiel: "en présentiel" };

export async function requestAppointment(student: User, raw: z.input<typeof appointmentSchema>) {
  if (!["eleve", "etudiant", "parent"].includes(student.role)) throw forbidden();
  const { lieuId, ...i } = appointmentSchema.parse(raw);
  let lieu: typeof schema.appointments.$inferInsert["lieu"] = null;
  if (i.channel === "presentiel") {
    const lieux = await lieuxActifs();
    const l = lieux.find((x) => x.id === lieuId) ?? (lieux.length === 1 && !lieuId ? lieux[0] : undefined);
    if (!l) throw new AppError(lieux.length ? "Choisis le lieu du rendez-vous." : "Les rendez-vous en présentiel ne sont pas proposés pour le moment.");
    lieu = l;
  }
  const [a] = await db.insert(schema.appointments).values({ studentId: student.id, ...i, lieu }).returning();
  // Conseillers et administrateurs : sans compte conseiller, une demande ne doit jamais rester sans personne de prévenu.
  const equipe = await db.select({ id: schema.users.id }).from(schema.users).where(or(eq(schema.users.role, "conseiller"), eq(schema.users.role, "admin")));
  const qui = `${student.firstName} ${student.lastName}`.trim();
  const body = [`${qui} · ${CANAUX[i.channel]}`, lieu ? lieuTexte(lieu) : null, i.preferredAt ? `Souhaité le ${i.preferredAt.toLocaleString("fr-FR", { timeZone: "Africa/Libreville", dateStyle: "full", timeStyle: "short" })} (heure de Libreville)` : null].filter(Boolean).join("\n");
  for (const c of equipe) await notify(c.id, { kind: "rdv", title: `Demande de rendez-vous : ${i.topic}`, body, link: "/conseiller" });
  return a;
}

export async function listAppointments(user: User) {
  // Un administrateur voit tous les rendez-vous ; un conseiller, les siens et les demandes non attribuées.
  if (user.role === "conseiller" || user.role === "admin") return db.select({ a: schema.appointments, s: { id: schema.users.id, firstName: schema.users.firstName, lastName: schema.users.lastName, country: schema.users.country } }).from(schema.appointments).innerJoin(schema.users, eq(schema.users.id, schema.appointments.studentId)).where(user.role === "admin" ? undefined : or(eq(schema.appointments.counselorId, user.id), isNull(schema.appointments.counselorId))).orderBy(asc(schema.appointments.preferredAt));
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
  await notify(a.studentId, { kind: "rdv", title: a.channel === "presentiel" ? "Rendez-vous en présentiel confirmé avec un conseiller" : "Rendez-vous confirmé avec un conseiller", body: `${quand} (heure de Libreville)${ou}${notes ? `\n${notes}` : ""}`, link: "/espace/conseiller", channels: ["app", "email", "sms"] });
  return a;
}

export async function closeAppointment(user: User, id: string, status: "termine" | "annule") {
  const [a] = await db.select().from(schema.appointments).where(eq(schema.appointments.id, id));
  if (!a) throw notFound("Rendez-vous");
  const unassigned = !a.counselorId && user.role === "conseiller"; // un conseiller peut décliner une demande non attribuée
  if (a.studentId !== user.id && a.counselorId !== user.id && !unassigned && user.role !== "admin") throw forbidden();
  await db.update(schema.appointments).set({ status }).where(eq(schema.appointments.id, id));
}
