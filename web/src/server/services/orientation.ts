import { and, desc, eq, inArray, isNotNull } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "../db";
import { publishable } from "./establishments";
import { appliquerFreins, budgetSuffisant, dureeAcceptable, serieConseillee, type Frein } from "@/lib/reco-filtres";
import { fiabilite } from "@/lib/test";
import { etabById } from "@/lib/data";
import { budgetVille, HYP } from "@/lib/devis";
import { enMad } from "@/lib/devises";

/** Enregistre un résultat de test RIASEC et met à jour le profil. */
const CODE = z.enum(["R", "I", "A", "S", "E", "C"]);
const resultSchema = z.object({
  answers: z.array(z.number().nullable()).max(300),
  scores: z.partialRecord(CODE, z.number().finite()),
  top: z.array(CODE).min(1).max(6),
  // Durée de la passation, mesurée par le navigateur. On la borne : elle ne sert qu'à repérer un test
  // bouclé en quelques secondes, et une valeur absurde ne doit pas entrer en base.
  secondes: z.number().int().min(0).max(86400).nullish(),
  // Aisance perçue : 0 à 2 par dimension, facultative (l'élève peut passer cette partie).
  aisance: z.partialRecord(CODE, z.number().int().min(0).max(2)).nullish(),
});

export async function saveResult(userId: string, rawAnswers: unknown, rawScores: unknown, rawTop: unknown, rawSecondes?: unknown, rawAisance?: unknown) {
  const { answers, scores, top, secondes, aisance } = resultSchema.parse({ answers: rawAnswers, scores: rawScores, top: rawTop, secondes: rawSecondes, aisance: rawAisance });
  const ais = aisance && Object.keys(aisance).length ? aisance : null;
  const [r] = await db.insert(schema.orientationResults).values({ userId, answers, scores, top, secondes: secondes ?? null, aisance: ais }).returning();
  await db.insert(schema.profiles).values({ userId, riasec: { scores, top, aisance: ais } }).onConflictDoUpdate({ target: schema.profiles.userId, set: { riasec: { scores, top, aisance: ais } } });
  return r;
}

/**
 * Historique des tests. Chaque passation porte `fiable` : recalculé ici à partir des réponses et de la
 * durée enregistrées (rien n'est cru du navigateur quant au verdict lui-même). Les passations d'avant le
 * 20/12/2026 n'ont pas de durée et ne sont jugées que sur les réponses.
 */
export async function history(userId: string) {
  const rows = await db.select().from(schema.orientationResults).where(eq(schema.orientationResults.userId, userId)).orderBy(desc(schema.orientationResults.createdAt));
  return rows.map((r) => ({ ...r, fiable: fiabilite((r.answers as (number | null)[]) ?? [], r.secondes) }));
}

type Metier = { id: string; nom: string; domaine: string; riasec: string[]; formations: string[] };
type Formation = { id: string; intitule: string; domaine: string; metiers: string[]; series_recommandees: Record<string, string[]>; duree_annees: number };

/**
 * Compatibilité (0-100) entre le profil RIASEC et une liste de codes (métier) : moyenne des scores du profil
 * pour ces codes, pondérée par leur rang (le premier code du métier compte le plus), rapportée au score maximal du profil.
 */
export function compat(scores: Record<string, number>, codes: string[]) {
  const max = Math.max(1, ...Object.values(scores));
  const w = codes.map((_, i) => (i === 0 ? 1 : i === 1 ? 0.7 : 0.5));
  const sum = codes.reduce((a, c, i) => a + w[i] * ((scores[c] ?? 0) / max), 0);
  return codes.length ? Math.round((sum / w.reduce((a, b) => a + b, 0)) * 100) : 0;
}

/**
 * Coût annuel le plus bas défendable pour une école : scolarité publiée par l'école + coût de la vie
 * le plus économe de sa ville, en dirhams. `null` si l'école ne publie pas ses tarifs — on ne tranche
 * pas sur une fourchette par type d'établissement (règle du 22/11/2026 : jamais de fourchette affichée,
 * et jamais de refus fondé sur une estimation).
 */
export function coutAnnuelMin(etabId: string, pays: string, ville: string): number | null {
  const frais = etabById[etabId]?.frais_publies?.min;
  if (frais == null) return null;
  const b = budgetVille(pays, ville);
  const vie = b ? b.total_mensuel.min * HYP.mois_par_an : 0;
  return Math.round(frais + vie);
}

/**
 * Moteurs 2 à 4 : profil RIASEC → métiers → formations (série du bac) → offres des établissements (Maroc) → établissements.
 * Les pourcentages partent des scores du test, puis chaque piste est minorée par ses freins réels pour
 * cet élève (série du bac, durée d'études acceptée, budget annuel) : voir `lib/reco-filtres.ts`. Les
 * freins sont renvoyés avec chaque piste, pour être dits à l'élève et non seulement subis par le classement.
 */
export async function recommend(userId: string, opts: { limit?: number } = {}) {
  const [p] = await db.select().from(schema.profiles).where(eq(schema.profiles.userId, userId));
  const riasec = p?.riasec ?? null;
  const top = riasec?.top ?? [];
  if (!riasec || !Object.keys(riasec.scores ?? {}).length) return { profil: top, ajustements: { serie: p?.serie ?? null, dureeMax: p?.preferences?.dureeMaxAnnees ?? null, budget: null, recules: 0 }, metiers: [], formations: [], offres: [], etablissements: [] };
  const scores = riasec.scores;
  const metiers = (await db.select().from(schema.refMetiers).where(eq(schema.refMetiers.published, true))).map((m) => m.data as Metier);
  const formations = (await db.select().from(schema.refFormations).where(eq(schema.refFormations.published, true))).map((f) => f.data as Formation);
  const serie = p?.serie;
  const prefVilles = p?.preferences?.villes ?? [];
  const dureeMax = p?.preferences?.dureeMaxAnnees ?? null;
  const budgetMad = p?.preferences?.budgetAnnuel ? enMad(p.preferences.budgetAnnuel, p.preferences.devise ?? "MAD") : null;
  const formById = new Map(formations.map((f) => [f.id, f]));
  const freinsFormation = (f: Formation): Frein[] => [
    ...(serieConseillee(f.series_recommandees, serie) ? [] : (["serie"] as Frein[])),
    ...(dureeAcceptable(f.duree_annees, dureeMax) ? [] : (["duree"] as Frein[])),
  ];
  // Métier : un métier n'est pas accessible par lui-même, mais par ses formations. Si AUCUNE de ses
  // formations n'est ouverte à la série de l'élève (ou ne tient dans la durée qu'il accepte), le métier
  // porte le frein — sinon le test le plaçait en tête d'une liste dont rien n'était atteignable.
  const freinsMetier = (m: Metier): Frein[] => {
    const fs = m.formations.map((id) => formById.get(id)).filter(Boolean) as Formation[];
    if (!fs.length) return [];
    return [
      ...(fs.some((f) => serieConseillee(f.series_recommandees, serie)) ? [] : (["serie"] as Frein[])),
      ...(fs.some((f) => dureeAcceptable(f.duree_annees, dureeMax)) ? [] : (["duree"] as Frein[])),
    ];
  };
  const scoredMetiers = metiers.map((m) => {
    const brut = compat(scores, m.riasec), freins = freinsMetier(m);
    return { m, brut, freins, s: appliquerFreins(brut, freins) };
  }).sort((a, b) => b.s - a.s || a.m.nom.localeCompare(b.m.nom)).slice(0, opts.limit ?? 12);
  // Formation : meilleur score BRUT des métiers visés (le frein du métier vient de ses formations, le
  // compter deux fois punirait deux fois la même chose), puis les freins de la formation elle-même.
  const fScore = new Map<string, number>();
  for (const { m, brut } of scoredMetiers) for (const fid of m.formations) fScore.set(fid, Math.max(fScore.get(fid) ?? 0, brut));
  const forms = formations.filter((f) => fScore.has(f.id)).map((f) => {
    const freins = freinsFormation(f);
    return { f, freins, serieOk: !freins.includes("serie"), s: appliquerFreins(fScore.get(f.id) ?? 0, freins) };
  }).sort((a, b) => b.s - a.s).slice(0, 12);
  const formScore = new Map(forms.map((x) => [x.f.id, x.s]));
  const formFreins = new Map(forms.map((x) => [x.f.id, x.freins]));
  const programs = forms.length ? await db.select({ p: schema.programs, e: schema.establishments }).from(schema.programs)
    .innerJoin(schema.establishments, eq(schema.establishments.id, schema.programs.establishmentId))
    .where(and(inArray(schema.programs.formationId, forms.map((x) => x.f.id)), eq(schema.programs.active, true), publishable, isNotNull(schema.establishments.label))) : [];
  // Offre : score de la formation, +3 points si la ville fait partie des villes d'études souhaitées,
  // puis le frein du budget — seule la scolarité PUBLIÉE par l'école peut le déclencher.
  const inPref = (e: typeof schema.establishments.$inferSelect, campuses: string[]) => prefVilles.length > 0 && [e.ville, ...campuses].some((v) => prefVilles.includes(v));
  const offres = programs.map(({ p, e }) => {
    const cout = coutAnnuelMin(e.id, e.pays, e.ville);
    const freins: Frein[] = [
      ...(budgetSuffisant(budgetMad, cout) ? [] : (["budget"] as Frein[])),
      ...(formFreins.get(p.formationId) ?? []),
    ];
    return {
      programId: p.id, title: p.title, formationId: p.formationId, campuses: p.campuses, homologated: p.homologated, statut: p.homologation?.statut ?? null,
      etablissement: { id: e.id, nom: e.nom, sigle: e.sigle, pays: e.pays, ville: e.ville, logo: e.logo, label: e.label },
      freins,
      // Signalé, jamais pénalisé : sans ce drapeau, une école qui cache ses tarifs passe devant une école
      // qui les publie dès que le budget serre — l'opacité serait récompensée par notre propre classement.
      tarifConnu: cout !== null,
      score: appliquerFreins(Math.min(99, (formScore.get(p.formationId) ?? 0) + (inPref(e, p.campuses) ? 3 : 0)), freins.includes("budget") ? ["budget"] : []),
    };
  }).sort((a, b) => b.score - a.score || a.etablissement.nom.localeCompare(b.etablissement.nom));
  // Diversité : à score égal, la 1re offre de chaque établissement passe avant la 2e d'un même établissement.
  const rank = new Map<string, number>();
  const ranked = offres.map((o) => { const k = rank.get(o.etablissement.id) ?? 0; rank.set(o.etablissement.id, k + 1); return { o, k }; });
  offres.splice(0, offres.length, ...ranked.sort((a, b) => b.o.score - a.o.score || a.k - b.k).map((x) => x.o));
  // Établissement : meilleure offre et nombre de formations compatibles.
  const byEtab = new Map<string, { etablissement: (typeof offres)[number]["etablissement"]; score: number; formations: number }>();
  for (const o of offres) {
    const cur = byEtab.get(o.etablissement.id);
    if (!cur) byEtab.set(o.etablissement.id, { etablissement: o.etablissement, score: o.score, formations: 1 });
    else { cur.formations++; cur.score = Math.max(cur.score, o.score); }
  }
  // Ce qui a joué sur le classement, et combien de pistes sont passées derrière : sans cette ligne,
  // l'élève voit sa liste changer sans savoir pourquoi, et les freins restent invisibles (les pistes
  // qu'ils minorent sortent justement du haut de la liste).
  const ajustements = {
    serie: serie ?? null,
    dureeMax,
    budget: p?.preferences?.budgetAnnuel ? { montant: p.preferences.budgetAnnuel, devise: p.preferences.devise ?? "MAD" } : null,
    recules: offres.filter((o) => o.freins.length).length,
  };
  return {
    profil: top,
    ajustements,
    metiers: scoredMetiers.map(({ m, s, freins }) => ({ id: m.id, nom: m.nom, domaine: m.domaine, score: s, freins })),
    formations: forms.map(({ f, s, serieOk, freins }) => ({ id: f.id, intitule: f.intitule, domaine: f.domaine, score: s, serieOk, freins })),
    offres: offres.slice(0, 24),
    etablissements: [...byEtab.values()].sort((a, b) => b.score - a.score || b.formations - a.formations).slice(0, 12),
  };
}
