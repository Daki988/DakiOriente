// Calendrier des candidatures (décembre 2026) : règle par défaut (année universitaire marocaine, réglable par
// l'administrateur) et dates propres à chaque école, fixées par l'école ou par l'équipe Navigoal (mode accompagné).
// Contrôlé au moment de commencer un vœu et de l'envoyer.
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "../db";
import { audit } from "../lib/audit";
import { AppError, forbidden } from "../lib/errors";
import { REGLE_MAROC, dateLongue, dateValide, debutJour, etatCalendrier, fenetre, finJour, type DatesEcole, type RegleDefaut } from "@/lib/calendrier";
import { etabById } from "@/lib/data";
import { assertMember, getEstablishment } from "./establishments";

type User = typeof schema.users.$inferSelect;
const CLE = "calendrier_candidatures";

export async function regleDefaut(): Promise<RegleDefaut> {
  const [row] = await db.select().from(schema.appSettings).where(eq(schema.appSettings.key, CLE));
  const v = (row?.value ?? {}) as Partial<RegleDefaut>;
  return { ouverture: v.ouverture ?? REGLE_MAROC.ouverture, cloture: v.cloture ?? REGLE_MAROC.cloture };
}

const jm = z.object({ mois: z.coerce.number().int().min(1).max(12), jour: z.coerce.number().int().min(1).max(31) });
export const regleSchema = z.object({ ouverture: jm, cloture: jm }).refine((r) => {
  const f = fenetre(2030, r);
  return dateValide(f.ouverture) && dateValide(f.cloture) && debutJour(f.ouverture) < finJour(f.cloture) && finJour(f.cloture).getTime() - debutJour(f.ouverture).getTime() <= 366 * 864e5;
}, { message: "Dates impossibles : l'ouverture (année précédant la rentrée) doit précéder la clôture, sur un an au plus." });

export async function enregistrerRegle(admin: User, raw: unknown) {
  if (admin.role !== "admin") throw forbidden();
  const value = regleSchema.parse(raw);
  await db.insert(schema.appSettings).values({ key: CLE, value, updatedBy: admin.id }).onConflictDoUpdate({ target: schema.appSettings.key, set: { value, updatedBy: admin.id, updatedAt: new Date() } });
  await audit(admin.id, "calendrier_defaut", "settings", CLE, value);
  return value;
}

async function datesEcole(eid: string): Promise<DatesEcole> {
  const [e] = await db.select({ c: schema.establishments.calendrier }).from(schema.establishments).where(eq(schema.establishments.id, eid));
  return e?.c ?? {};
}

/** État des candidatures d'une école aujourd'hui (public : affiché aux candidats). */
export async function etatEcole(eid: string, d = new Date()) {
  return etatCalendrier(d, await regleDefaut(), await datesEcole(eid));
}

/** États de plusieurs écoles (liste de vœux de l'élève). */
export async function etatsEcoles(eids: string[], d = new Date()) {
  if (!eids.length) return {} as Record<string, ReturnType<typeof etatCalendrier>>;
  const regle = await regleDefaut();
  const out: Record<string, ReturnType<typeof etatCalendrier>> = {};
  for (const eid of [...new Set(eids)]) out[eid] = etatCalendrier(d, regle, await datesEcole(eid));
  return out;
}

/** Refuse un nouveau vœu ou un envoi hors des dates de candidature de l'école. */
export async function verifierOuvert(eid: string, d = new Date()) {
  const s = await etatEcole(eid, d);
  if (s.ouvert) return s;
  const nom = etabById[eid]?.sigle ?? etabById[eid]?.nom ?? "Cet établissement";
  throw new AppError(`${nom} n'accepte pas encore les candidatures pour la rentrée ${s.rentree} : ouverture le ${dateLongue(s.ouverture)}, jusqu'au ${dateLongue(s.cloture)}.`, 400, "candidatures_fermees");
}

/** Réglages vus par l'école (ou l'équipe) : état, rentrées modifiables, dates propres et règle par défaut. */
export async function reglagesEcole(user: User, eid: string, d = new Date()) {
  await assertMember(user, eid);
  await getEstablishment(eid);
  const regle = await regleDefaut();
  const dates = await datesEcole(eid);
  const etat = etatCalendrier(d, regle, dates);
  const rentrees = [etat.rentree, etat.rentree + 1].map((r) => ({ ...fenetre(r, regle, dates), defaut: fenetre(r, regle) }));
  return { etat, rentrees, regle };
}

const datesSchema = z.object({
  rentree: z.coerce.number().int().min(2025).max(2100),
  ouverture: z.string().refine(dateValide, "Date d'ouverture invalide.").optional(),
  cloture: z.string().refine(dateValide, "Date de clôture invalide.").optional(),
  defaut: z.boolean().optional(),
});

/** L'école (ou l'équipe Navigoal) fixe ses dates pour une rentrée, ou revient au calendrier par défaut. */
export async function enregistrerDates(user: User, eid: string, raw: unknown, d = new Date()) {
  await assertMember(user, eid);
  const i = datesSchema.parse(raw);
  const etat = await etatEcole(eid, d);
  if (i.rentree < etat.rentree || i.rentree > etat.rentree + 1) throw new AppError(`Rentrées modifiables : ${etat.rentree} et ${etat.rentree + 1}.`);
  const dates = { ...(await datesEcole(eid)) };
  // Les rentrées passées ne servent plus : on ne les garde pas.
  for (const k of Object.keys(dates)) if (Number(k) < etat.rentree) delete dates[k];
  if (i.defaut) delete dates[String(i.rentree)];
  else {
    if (!i.ouverture || !i.cloture) throw new AppError("Indiquez la date d'ouverture et la date de clôture.");
    if (debutJour(i.ouverture) >= finJour(i.cloture)) throw new AppError("La clôture doit suivre l'ouverture.");
    const min = `${i.rentree - 2}-09-01`, max = `${i.rentree}-12-31`;
    if (i.ouverture < min || i.cloture > max) throw new AppError(`Pour la rentrée ${i.rentree}, les dates vont du 1er septembre ${i.rentree - 2} au 31 décembre ${i.rentree}.`);
    dates[String(i.rentree)] = { ouverture: i.ouverture, cloture: i.cloture };
  }
  await db.update(schema.establishments).set({ calendrier: dates, updatedAt: new Date() }).where(eq(schema.establishments.id, eid));
  await audit(user.id, "calendrier_ecole", "establishment", eid, { rentree: i.rentree, ...(i.defaut ? { defaut: true } : { ouverture: i.ouverture, cloture: i.cloture }) });
  return reglagesEcole(user, eid, d);
}

/** Back-office : règle par défaut et, pour chaque école publiée, les dates de la rentrée en cours. */
export async function vueAdmin(d = new Date()) {
  const regle = await regleDefaut();
  const rows = await db.select({ id: schema.establishments.id, nom: schema.establishments.nom, c: schema.establishments.calendrier }).from(schema.establishments);
  const ecoles = rows.map((r) => ({ id: r.id, nom: r.nom, ...etatCalendrier(d, regle, r.c ?? {}) }));
  return { regle, defaut: etatCalendrier(d, regle), ecoles: Object.fromEntries(ecoles.map((e) => [e.id, e])) };
}
