// Lectures des robots des assistants IA (table robots_ia) et visiteurs venus d'un assistant (page_views).
// `noterRobot` est appelé par app.js (via outils/robots-ia.mjs) pour chaque page servie à un robot admis :
// cumul en mémoire, écrit en base toutes les minutes (une requête par page et non par lecture). Ne lève jamais d'erreur.
import { and, desc, gte, inArray, lt, sql } from "drizzle-orm";
import { db, schema } from "../db";
import { forbidden } from "../lib/errors";
import { ASSISTANTS, assistantDe, pageComptee, robotIa } from "../../lib/assistants-ia";

type User = typeof schema.users.$inferSelect;

const enAttente = new Map<string, number>(); // jour|robot|usage|page → lectures
let minuteur: ReturnType<typeof setInterval> | null = null;

export function noterRobot(ua: string, url: string) {
  try {
    const r = robotIa(ua), page = pageComptee(url);
    if (!r || !page) return;
    const cle = [new Date().toISOString().slice(0, 10), r.robot, r.usage, page].join("|");
    enAttente.set(cle, (enAttente.get(cle) ?? 0) + 1);
    if (!minuteur) { minuteur = setInterval(() => void ecrire(), 60_000); minuteur.unref?.(); }
  } catch { /* la mesure ne doit jamais gêner la réponse */ }
}

export async function ecrire() {
  if (!enAttente.size) return;
  const lignes = [...enAttente.entries()].map(([k, n]) => { const [day, robot, usage, path] = k.split("|"); return { day, robot, usage, path, n }; });
  enAttente.clear();
  const t = schema.robotsIa;
  try {
    await db.insert(t).values(lignes).onConflictDoUpdate({ target: [t.day, t.robot, t.usage, t.path], set: { n: sql`${t.n} + excluded.n` } });
    // Conservation : 13 mois.
    if (Math.random() < 0.01) await db.delete(t).where(lt(t.day, new Date(Date.now() - 396 * 864e5).toISOString().slice(0, 10)));
  } catch (e) { console.error("[robots IA] écriture impossible :", (e as Error).message); }
}

/** Bloc « Assistants IA » de /admin/audience, depuis le jour `depuis` (AAAA-MM-JJ). */
export async function statistiquesIa(admin: User, depuis: string) {
  if (admin.role !== "admin") throw forbidden();
  const t = schema.robotsIa, pv = schema.pageViews;
  const w = gte(t.day, depuis);
  const total = sql<number>`sum(${t.n})`;
  const [parRobot, pages, sources] = await Promise.all([
    db.select({ robot: t.robot, usage: t.usage, n: total }).from(t).where(w).groupBy(t.robot, t.usage),
    db.select({ chemin: t.path, n: total }).from(t).where(and(w, sql`${t.usage} = 'lecture'`)).groupBy(t.path).orderBy(desc(total)).limit(10),
    // Provenances déjà enregistrées : nouvelles (« chatgpt ») et anciennes (« chatgpt.com », « perplexity.ai »…).
    db.select({ source: pv.source, n: sql<number>`count(*)`, visiteurs: sql<number>`count(distinct ${pv.visitor} || ${pv.day})` }).from(pv)
      .where(and(gte(pv.day, depuis), inArray(pv.source, [...Object.keys(ASSISTANTS), "chatgpt.com", "chat.openai.com", "perplexity.ai", "claude.ai", "gemini.google.com", "copilot.microsoft.com", "copilot.cloud.microsoft", "chat.mistral.ai", "chat.deepseek.com", "grok.com", "meta.ai"])))
      .groupBy(pv.source),
  ]);
  const assistants = new Map<string, { id: string; nom: string; visiteurs: number; entrees: number; lectures: number; index: number }>();
  const ligne = (id: string) => {
    const x = assistants.get(id) ?? { id, nom: ASSISTANTS[id] ?? id, visiteurs: 0, entrees: 0, lectures: 0, index: 0 };
    assistants.set(id, x);
    return x;
  };
  for (const s of sources) { const id = assistantDe(s.source); if (id) { const x = ligne(id); x.visiteurs += Number(s.visiteurs); x.entrees += Number(s.n); } }
  for (const r of parRobot) { const x = ligne(r.robot); if (r.usage === "lecture") x.lectures += Number(r.n); else x.index += Number(r.n); }
  for (const id of ["chatgpt", "perplexity", "claude"]) ligne(id);
  const liste = [...assistants.values()].sort((a, b) => b.lectures + b.visiteurs - (a.lectures + a.visiteurs) || a.nom.localeCompare(b.nom));
  return {
    assistants: liste,
    total: { visiteurs: liste.reduce((s, x) => s + x.visiteurs, 0), lectures: liste.reduce((s, x) => s + x.lectures, 0), index: liste.reduce((s, x) => s + x.index, 0) },
    pages: pages.map((p) => ({ chemin: p.chemin, n: Number(p.n) })),
  };
}
