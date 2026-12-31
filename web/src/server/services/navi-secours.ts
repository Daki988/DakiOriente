/**
 * Navi sans IA : version simplifiée, à règles, utilisée quand le service d'IA ne répond pas
 * (clé absente ou refusée, crédit épuisé, panne). Demande de l'utilisateur du 31/12/2026.
 *
 * On reconnaît le sujet de la question (école, prix, métier, visa, bourse, dossier…), puis on répond avec
 * les mêmes données que Navi : outils de lecture de `navi.ts`, reçus en paramètre. Rien n'est inventé :
 * sans réponse sûre, on le dit et on propose un conseiller. Aucun appel extérieur, aucun coût.
 */
import { eq } from "drizzle-orm";
import { db, schema } from "../db";
import { tauxDuJour } from "../lib/taux";
import { DESTINATIONS_ACTIVES, etablissements, formationById, formations, metiers, series, metierById, villesOf, type Etablissement, type Serie } from "@/lib/data";
import { norm, slugVille } from "@/lib/catalogue";
import { dateLongue, etatCalendrier } from "@/lib/calendrier";
import { convertirDe, devisePays, enMad, formatMontant } from "@/lib/devises";
import { nomPays, paysOrigine, visaDestination } from "@/lib/pays-origine";
import { FRAIS_DOSSIER_TEXTE } from "@/lib/frais-dossier";
import { reservee, residencesEtudiantes } from "@/lib/residences";
import { regleDefaut } from "./calendrier-candidatures";
import { chercherDocuments } from "./navi-documents";
import type { _outils, Carte } from "./navi";

type User = typeof schema.users.$inferSelect;
type Outils = typeof _outils;
type Afficher = Parameters<Outils["construireCartes"]>[0];
export type Entree = { question: string; precedentes: string[]; premiere: boolean; user: User | null; pays: string | null; chemin: string };
export type ReponseSecours = { texte: string; cartes: Carte[]; sujet: string };

// ---------------------------------------------------------------- Panne de l'IA
// Mémorisée en base (table counters) : l'hébergeur relance souvent l'application. Pendant la pause, Navi
// répond tout de suite sans IA ; ensuite, la question suivante refait un essai et l'IA revient d'elle-même.
const CLE_PANNE = "panne-navi-ia";
export const secoursActif = () => process.env.NAVI_SECOURS !== "0";
export async function noterPanne(statut?: number) {
  const pause = statut === 401 || statut === 403 || statut === 400 || statut === 402 ? 15 * 60 : 60;
  const value = Math.floor(Date.now() / 1000) + pause;
  await db.insert(schema.counters).values({ key: CLE_PANNE, value }).onConflictDoUpdate({ target: schema.counters.key, set: { value } }).catch(() => {});
}
export async function iaEnPanne() {
  if (!process.env.ANTHROPIC_API_KEY) return true;
  const [c] = await db.select({ v: schema.counters.value }).from(schema.counters).where(eq(schema.counters.key, CLE_PANNE)).limit(1).catch(() => []);
  return !!c && c.v * 1000 > Date.now();
}
/** Panne constatée et pas encore démentie par une réponse de l'IA (un jour au plus) : on n'annonce pas « notre IA »,
 *  même quand la pause est finie et qu'un nouvel essai est permis. */
export async function iaAnnoncable() {
  if (!process.env.ANTHROPIC_API_KEY) return false;
  const [c] = await db.select({ v: schema.counters.value }).from(schema.counters).where(eq(schema.counters.key, CLE_PANNE)).limit(1).catch(() => []);
  return !c || c.v * 1000 < Date.now() - 864e5;
}
export const finDePanne = () => db.delete(schema.counters).where(eq(schema.counters.key, CLE_PANNE)).catch(() => {});

// ---------------------------------------------------------------- Compréhension de la question
/** Texte sans accents ni ponctuation, entouré d'espaces : les mots se cherchent entiers. */
const plat = (s: string) => ` ${norm(s).replace(/['’]/g, " ").replace(/[^a-z0-9+]+/g, " ").trim()} `;
const mots = (s: string) => plat(s).trim().split(" ").filter(Boolean);

const VILLES = [...new Set(etablissements.flatMap((e) => villesOf(e)))].sort((a, b) => b.length - a.length);
const villeDans = (q: string) => VILLES.find((v) => q.includes(plat(v))) ?? (/ (casa) /.test(q) ? "Casablanca" : / marrakesh /.test(q) ? "Marrakech" : null);

// Sigles trop proches d'un mot courant : reconnus seulement s'ils sont écrits en majuscules.
const ecoleDans = (brut: string): Etablissement | null => {
  const q = plat(brut);
  const trouvees = etablissements.map((e) => {
    const sigle = plat(e.sigle), nom = plat(e.nom);
    if (nom.trim().length > 6 && q.includes(nom)) return { e, l: nom.length };
    if (!q.includes(sigle)) return null;
    return sigle.trim().length >= 4 || new RegExp(`(^|[^A-Za-z])${e.sigle.replace(/[^A-Za-z0-9 ]/g, ".")}($|[^A-Za-z])`).test(brut) || ["uir", "uic", "upm", "upf", "uao", "hem", "hec", "iga", "ecc"].includes(sigle.trim()) || q.trim() === sigle.trim() ? { e, l: sigle.length } : null;
  }).filter((x) => x !== null);
  return trouvees.sort((a, b) => b.l - a.l)[0]?.e ?? null;
};

// Mots de tous les jours → mots du catalogue.
const SYNONYMES: [RegExp, string][] = [
  [/ (medecin|medecine|docteur|toubib|chirurgien|pediatre|cardiologue|gyneco\w*) /, "medecine"],
  [/ (infirmier|infirmiere|infirmiers|infirmieres|infirmerie) /, "infirmieres"],
  [/ (dentiste|dentaire) /, "dentaire"], [/ (pharmacien|pharmacienne|pharmacie) /, "pharmacie"],
  [/ (sage femme|sages femmes|maieutique) /, "sage-femme"], [/ (kine|kinesitherapie|kinesitherapeute) /, "kinesitherapie"],
  [/ (informatique|informaticien|informaticienne|dev|developpeur|developpeuse|programmation|programmeur|codage|coder|logiciel) /, "informatique"],
  [/ (ia|intelligence artificielle|data|big data) /, "intelligence artificielle data"], [/ (cyber|cybersecurite|hacker|hacking) /, "cybersecurite"],
  [/ (reseau|reseaux|telecom|telecoms|telecommunications?) /, "reseaux"],
  [/ (btp|batiment|genie civil|travaux publics|construction) /, "genie civil"], [/ (architecte|architecture) /, "architecte"],
  [/ (compta|comptable|comptabilite|expert comptable) /, "comptabilite"], [/ (finance|finances|financier|financiere|banque|banquier|banquiere|assurance|trader) /, "finance"],
  [/ (rh|ressources humaines) /, "ressources humaines"], [/ (sante|medical|medicale|paramedical|paramedicale|hopital) /, "infirmieres kinesitherapie medecine"],
  [/ (gestion|management|manager|business|administration des affaires|entreprise|entrepreneur|entrepreneuriat) /, "gestion management"],
  [/ (commerce|commercial|commerciale|commerciales) /, "management business commercialisation"], [/ (vente|marketing|digital) /, "marketing commercialisation"],
  [/ (logistique|transport|supply chain|transit|transitaire|douane|douanier) /, "logistique"],
  [/ (droit|avocat|avocate|juriste|notaire|juge|magistrat|magistrature) /, "droit"],
  [/ (relations internationales|diplomate|diplomatie|sciences politiques) /, "diplomatie politiques"],
  [/ (journaliste|journalisme|presse) /, "journalisme"], [/ (communication|community manager) /, "communication"],
  [/ (audiovisuel|cinema|realisateur|montage video) /, "audiovisuel"], [/ (design|graphiste|graphisme|infographie|styliste|mode) /, "design"],
  [/ (tourisme|voyages?) /, "tourisme"], [/ (hotellerie|hotel|hotelier|restauration|cuisine|cuisinier|cuisiniere) /, "hotelier"],
  [/ (pilote|aeronautique|aviation|avion|aerien) /, "aeronautiques"], [/ (agronomie|agronome|agriculture|agricole) /, "agronom agricole"],
  [/ (electricien|electricite|electrique|electrotechnique|electronique) /, "electrique electrotechnique"], [/ (mecanique|mecanicien|automobile) /, "mecanique"],
  [/ (petrole|gaz|petrolier) /, "petrole"], [/ (mines|geologie|geologue) /, "geologie mines"], [/ (energie|energies|solaire|renouvelables?) /, "energies renouvelables"],
  [/ (psychologie|psychologue|psycho) /, "psychologie"], [/ (professeur|prof|enseignant|enseignante|enseignement) /, "enseignement education"],
  [/ (economie|economiste) /, "economi"], [/ (langues|traducteur|traduction|interprete) /, "langues traduction"], [/ (biologie|laboratoire|laborantin) /, "biologie"],
  [/ (chimie|chimiste) /, "chimi"], [/ (maths|mathematiques|statistiques?|statisticien) /, "mathematiques statisticien"], [/ (industriel|industrielle) /, "industriel"],
  [/ (sport|staps|coach) /, "sport"], [/ (veterinaire) /, "veterinaire"], [/ (environnement|ecologie) /, "environnement"], [/ (ingenieur|ingenieure|ingenierie) /, "ingenieur"],
];
// Fautes de frappe : un mot long à une lettre près d'un mot connu.
const CONNUS = [...new Set(SYNONYMES.flatMap(([r]) => r.source.match(/[a-z]{7,}/g) ?? []))];
function proche(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 1 || a === b) return a === b;
  let i = 0; while (i < a.length && a[i] === b[i]) i++;
  let j = 0; while (j < Math.min(a.length, b.length) - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
  return Math.max(a.length, b.length) - i - j <= 1;
}
/** Domaine ou métier visé, écrit avec les mots du catalogue ; null si la question n'en cite aucun. */
export function sujetDans(q: string): string | null {
  const corrige = ` ${q.trim().split(" ").map((m) => (m.length >= 7 && !CONNUS.includes(m) ? CONNUS.find((c) => proche(m, c)) ?? m : m)).join(" ")} `;
  const s = SYNONYMES.filter(([r]) => r.test(corrige)).map(([, v]) => v);
  // « ingénieur informatique » : le domaine compte plus que le mot « ingénieur ».
  const utiles = s.length > 1 ? s.filter((x) => x !== "ingenieur") : s;
  return utiles.length ? utiles.slice(0, 2).join(" ") : null;
}

const niveauDans = (q: string) => (/ (bts|dut|deust|bac \+?2|bac\+2|technicien specialise) /.test(q) ? "niv-bac2" : / (licence|bachelor|bac \+?3|bac\+3) /.test(q) ? "niv-bac3" : / (master|mastere|ingenieur|bac \+?5|bac\+5) /.test(q) ? "niv-bac5" : null);

/** Budget annuel cité dans la question, en dirhams, et tel que la personne l'a écrit. */
export function budgetDans(brut: string, pays: string | null): { mad: number; texte: string } | null {
  const t = norm(brut).replace(/bac\s*\+?\s*\d/g, " ").replace(/[\u00a0\u202f]/g, " ");
  const m = t.match(/(\d{1,3}(?:[ .]\d{3})+|\d+(?:[.,]\d+)?)\s*(millions?|mille|k|m)?\s*(?:de\s+)?(f\s?cfa|fcfa|cfa|xaf|xof|francs?|f|dirhams?|dhs?|mad|euros?|€)?(?![a-z0-9])/);
  if (!m || !(m[2] || m[3] || / budget | moins de | maximum /.test(plat(brut)))) return null;
  const base = /^\d{1,3}([ .]\d{3})+$/.test(m[1]) ? Number(m[1].replace(/[ .]/g, "")) : Number(m[1].replace(",", "."));
  const n = base * (/^m/.test(m[2] ?? "") && m[2] !== "mille" ? 1e6 : m[2] ? 1000 : 1) * (/ par mois | mensuel| mois /.test(plat(brut)) ? 12 : 1);
  if (!Number.isFinite(n) || n < 100) return null;
  const locale = pays ? devisePays(pays) : null;
  const dev = !m[3] ? locale ?? "MAD" : /^(d|mad)/.test(m[3]) ? "MAD" : /^(eur|€)/.test(m[3]) ? "EUR" : locale === "XOF" || m[3] === "xof" ? "XOF" : "XAF";
  const v = enMad(n, dev);
  return v && v >= 1000 ? { mad: Math.round(v), texte: formatMontant(n, dev) } : null;
}

/** « bac D », « série A1 », « terminale G2 » : la série du pays de la personne (Gabon par défaut). */
export function serieDans(q: string, pays: string | null): Serie | null {
  for (const m of q.matchAll(/ (?:bac|bacc|serie|terminale|tle) ([a-z][a-z0-9]{0,6})(?= )/g)) {
    const s = [pays, "GA"].map((p) => series.find((x) => x.pays === p && norm(x.code) === m[1])).find(Boolean);
    // « bac a Casablanca », « bac pro » : ni une série ni une lettre isolée suivie d'un lieu.
    if (s && !(m[1] === "a" && villeDans(q))) return s;
  }
  return null;
}

const paysDans = (q: string) => paysOrigine.find((p) => p.id !== "MA" && q.includes(plat(p.nom)))?.id
  ?? (/ gabonais/.test(q) ? "GA" : / camerounais/.test(q) ? "CM" : / ivoirien/.test(q) ? "CI" : / congolais/.test(q) ? "CG" : / senegalais/.test(q) ? "SN" : / malien/.test(q) ? "ML" : / burkinabe/.test(q) ? "BF" : null);

// Pages rédigées, lisibles en extrait (les pages de listes ou de calcul donneraient des morceaux d'écran).
const PAGES = /^\/(ressources\/(?!$|convertisseur|calculateur)|parents|cgu|confidentialite|bourses\/.|navilease\/(comment|cgu)|navitravel\/cgu)/;
const COURANTS = new Set(["comment", "quelle", "quelles", "quels", "quel", "pour", "avec", "dans", "sont", "maroc", "veux", "peut", "peux", "faire", "faut", "avoir", "etre", "cette", "pendant", "etudes", "etudier", "mes", "nous", "vous", "navigoal", "savoir", "besoin", "voudrais", "plus"]);

// ---------------------------------------------------------------- Réponses
const MENU = ["Trouver ma formation", "Combien ça coûte ?", "Comment s'inscrire ?"];
const VIDE: Afficher = { etablissements: [], formation_id: null, devis: null, liens: [], conseiller: false, suggestions: [] };
const debutPhrases = (t: string, max: number) => {
  let s = "";
  for (const p of t.replace(/\s+/g, " ").trim().match(/[^.!?]+[.!?]+(?=\s|$)|[^.!?]+$/g) ?? []) { if (s && (s + p).length > max) break; s += p; }
  return s.trim().slice(0, max + 120);
};

export async function repondreSansIA(e: Entree, o: Outils): Promise<ReponseSecours> {
  const { question, user, chemin } = e;
  const q = plat(question);
  const dit = (r: RegExp) => r.test(q);
  const pays = paysDans(q) ?? e.pays;
  const taux = await tauxDuJour();
  const dev = pays ? devisePays(pays) : null;
  const prix = (mad: number) => {
    const loc = dev && dev !== "MAD" ? convertirDe(mad, "MAD", dev, taux) : null;
    return loc != null ? `${formatMontant(loc, dev!)} (${formatMontant(mad, "MAD")})` : formatMontant(mad, "MAD");
  };
  /** Formations classées par mots de la question présents dans l'intitulé, puis les plus accessibles après le bac. */
  const chercher = async (texte: string, a: { ville?: string | null; niveau?: string | null; parPrix?: boolean; budget?: number | null }) => {
    const r = await o.chercherFormations({ texte, pays: null, label: null, limite: 10, ville: a.ville ?? null, niveau: a.niveau ?? null, tri: a.parPrix ? "prix" : null, budget_annuel_max_mad: a.budget ?? null });
    const ts = texte.split(" ").map((t) => t.slice(0, 8));
    const pts = (i: string) => ts.filter((t) => norm(i).includes(t)).length;
    const rang = (n: number) => (n === 3 ? 0 : n === 5 ? 1 : n === 2 ? 2 : 3);
    const f = [...r.formations].sort((x, y) => pts(y.intitule) - pts(x.intitule) || rang(x.duree_annees) - rang(y.duree_annees) || y.nb_etablissements - x.nb_etablissements);
    return { total: r.total, formations: f.some((x) => pts(x.intitule)) ? f.filter((x) => pts(x.intitule)) : f };
  };
  /** Formations d'une école dans un domaine : intitulé, domaine ou métiers visés. */
  const dansEcole = (x: Etablissement, texte: string) => {
    // L'informatique d'une école peut s'appeler « data science », « télécommunications » ou « cybersécurité ».
    const ts = `${texte}${/informatique/.test(texte) ? " data telecom cybersec" : ""}`.split(" ").map((t) => t.slice(0, 8));
    const n = (f: (typeof formations)[number]) => { const i = norm(f.intitule), a = norm(`${f.domaine} ${f.metiers.map((m) => metierById[m]?.nom ?? "").join(" ")}`); return ts.filter((t) => i.includes(t)).length * 2 + ts.filter((t) => a.includes(t)).length; };
    return x.formations.map((id) => formationById[id]).filter(Boolean).map((f) => ({ f, s: n(f) })).filter((y) => y.s > 0).sort((a, b) => b.s - a.s || a.f.duree_annees - b.f.duree_annees).map((y) => y.f);
  };
  /** Métier nommé dans la question (« pilote », « avocat »), sinon rien. */
  const metierDit = () => metiers.find((m) => mots(m.nom).some((x) => x.length > 4 && !/^(ingenieur|technicien|charge|responsable|expert|chef|agent|specialiste)/.test(x) && q.includes(` ${x.slice(0, Math.max(5, x.length - 2))}`)));
  const part = (x: { partenaire_navigoal?: boolean }) => (x.partenaire_navigoal ? ", partenaire Navigoal" : "");
  const scolarite = (id: string) => { const f = o.fraisPublies(id); return f ? `scolarité ${f.min === f.max ? "" : "à partir de "}${prix(f.min)} par an` : "scolarité non publiée par l'école"; };
  const cartesEcoles: Carte[] = [];
  const rendre = async (sujet: string, texte: string, a: Partial<Afficher> = {}): Promise<ReponseSecours> => {
    const cartes = [...cartesEcoles, ...(await o.construireCartes({ ...VIDE, ...a }, pays))];
    const note = e.premiere ? "\n\nJe réponds en version simplifiée en ce moment : pose-moi des questions courtes et précises." : "";
    return { sujet, texte: texte + note, cartes };
  };

  // Ce dont on parlait : une question courte (« et à Rabat ? », « et le prix ? ») garde l'école ou le domaine précédent.
  const ecoleDite = ecoleDans(question);
  let ecole = ecoleDite, sujet = sujetDans(q), ville = villeDans(q);
  const villeDite = ville;
  const montant = budgetDans(question, pays);
  const budget = montant?.mad ?? null;
  if (!ecole && !sujet) {
    const court = mots(question).length <= 9;
    for (const p of court ? e.precedentes.slice(-6).reverse() : []) {
      const qp = plat(p);
      if (!ville) ville = villeDans(qp);
      const s = sujetDans(qp), ec = ecoleDans(p);
      if (s || (ec && !villeDite)) { sujet = s; ecole = ec && !villeDite ? ec : null; break; }
    }
    const surEcole = chemin.match(/^\/etablissements\/([^/?]+)/)?.[1];
    if (!ecole && !sujet && !villeDite && surEcole) ecole = etablissements.find((x) => x.id === surEcole) ?? null;
  }
  const surFormation = !ecole && !sujet ? formationById[chemin.match(/^\/formations\/([^/?]+)/)?.[1] ?? ""] ?? null : null;
  const niveau = niveauDans(q);

  // 1. Une personne qui va mal passe avant tout le reste.
  if (dit(/ (suicide|suicider|me tuer|en finir|mourir|envie de rien|deprime|depression|harcele|harcelement|me frappe|viol|violee|desespere|desesperee|plus la force) | n en peux plus /))
    return rendre("détresse", "Ce que tu écris compte, et tu n'as pas à rester seul·e avec ça. Parle maintenant à un adulte de confiance : un parent, un proche, un professeur, l'infirmerie de ton école. Si tu es en danger, appelle les secours ou va à l'hôpital le plus proche.\n\nUn conseiller Navigoal peut aussi t'écouter et t'aider à faire le point sur tes études.", { conseiller: true });

  // 2. Parler à quelqu'un.
  if (dit(/ (conseiller|conseillere|humain|quelqu un|une personne|appeler|telephone|numero|whatsapp|contacter|contact|rendez vous|rdv) /) && !dit(/ devenir (conseiller|conseillere) /) && !ecoleDite)
    return rendre("conseiller", "Bien sûr. Tu peux écrire à un conseiller Navigoal avec le bouton ci-dessous. Tu peux aussi demander un rendez-vous depuis ton espace : les conditions et le tarif y sont affichés avant toute demande.", { conseiller: true, liens: [{ libelle: "Demander un rendez-vous", chemin: user?.role === "parent" ? "/parent/conseiller/" : "/espace/conseiller/" }] });

  // 3. Politesse et présentation.
  if (dit(/ (qui es tu|tu es qui|t es qui|c est quoi navi|tu fais quoi|que sais tu faire|tu peux faire quoi|es tu un robot|es tu une ia) /) || dit(/ (c est quoi|qu est ce que|qu est ce qu) (navigoal|le site) /))
    return rendre("présentation", `Je suis Navi, l'assistant de Navigoal. Navigoal t'aide à choisir ton métier, ta formation et ton école au Maroc, à calculer le budget et à envoyer ton dossier. On y trouve ${DESTINATIONS_ACTIVES.length === 1 ? etablissements.filter((x) => x.pays === "MA").length : etablissements.length} établissements privés autorisés ou reconnus.`, { suggestions: MENU });
  if (mots(question).length <= 6 && dit(/^ (bonjour|bonsoir|salut|slt|hello|hi|coucou|bjr|bsr|cc|yo|hey|mbolo)( |$)/))
    return rendre("salutation", `Salut${user?.firstName ? ` ${user.firstName}` : ""} 👋 Dis-moi ce que tu cherches : un métier, une formation, une école, un prix ou une démarche.`, { suggestions: MENU });
  if (mots(question).length <= 6 && dit(/ (merci|super|parfait|d accord|ok|okay|au revoir|bye|a bientot|genial|top) /) && !sujet && !ecoleDite)
    return rendre("politesse", "Avec plaisir 🙂 Autre chose que tu veux savoir ?", { suggestions: MENU });

  // 4. Mes candidatures.
  if (dit(/ (ou en est|suivi|suivre|avancement|statut|etat) /) && dit(/ (dossier|candidature|candidatures|demande|inscription) /) || dit(/ (mon dossier|mes candidatures|ma candidature|ma liste de voeux|mes voeux) /) && !dit(/ (frais|prix|combien|comment|pieces|documents) /)) {
    type Vue = { formation: string; etablissement: string; statut: string; pieces_demandees: string[]; page: string };
    const m = (await o.monEspace(user)) as { connecte: boolean; candidatures?: Vue[]; enfants?: { prenom: string; candidatures: Vue[] }[] };
    if (!m.connecte) return rendre("dossier", "Pour voir où en est ton dossier, connecte-toi : tout est dans ton espace, vœu par vœu. Pas encore de compte ? C'est gratuit.", { liens: [{ libelle: "Me connecter", chemin: "/connexion/" }, { libelle: "Créer mon compte", chemin: "/inscription/" }] });
    const lignes = [...(m.candidatures ?? []).map((c) => ({ c, qui: "" })), ...(m.enfants ?? []).flatMap((x) => x.candidatures.map((c) => ({ c, qui: `${x.prenom} · ` })))];
    if (!lignes.length) return rendre("dossier", user?.role === "parent" ? "Aucune candidature pour l'instant du côté de vos enfants." : "Tu n'as pas encore de vœu dans ta liste. Choisis une formation, puis « Ajouter à ma liste de vœux ».", { liens: [{ libelle: "Voir les formations", chemin: "/formations/" }] });
    return rendre("dossier", `Voici où tu en es :\n${lignes.slice(0, 6).map(({ c, qui }) => `- ${qui}**${c.formation}** (${c.etablissement}) : ${c.statut}${c.pieces_demandees.length ? `. À fournir : ${c.pieces_demandees.join(", ")}` : ""}`).join("\n")}`, { liens: [{ libelle: "Ouvrir mon espace", chemin: user?.role === "parent" ? "/parent/" : "/espace/candidatures/" }] });
  }

  // 5. Compte.
  if (dit(/ (mot de passe|mdp) /)) return rendre("compte", "Mot de passe oublié ? Demande-en un nouveau ici, avec l'adresse e-mail ou le téléphone de ton compte.", { liens: [{ libelle: "Nouveau mot de passe", chemin: "/mot-de-passe-oublie/" }] });
  if (dit(/ (code) /) && dit(/ (recu|recois|recoit|verification|arrive) /)) return rendre("compte", "Tu n'as pas reçu le code ? Regarde dans les courriers indésirables, puis demande un nouvel envoi. Tu peux aussi ouvrir ton espace sans attendre : la vérification se fait plus tard.", { liens: [{ libelle: "Me connecter", chemin: "/connexion/" }], conseiller: true });
  if (dit(/ (creer|ouvrir|cree) /) && dit(/ compte /) && !dit(/ (banque|bancaire) /)) return rendre("compte", "Créer un compte est gratuit et prend une minute. Tu gardes ensuite tes formations, ton test d'orientation et ton dossier au même endroit.", { liens: [{ libelle: "Créer mon compte", chemin: "/inscription/" }] });

  // 6. Frais de dossier Navigoal.
  if (dit(/ (frais de dossier|rembourse|remboursement|remboursable|rembourser|rembourses) /) || (dit(/ (payer|payant|gratuit|coute|prix|tarif) /) && dit(/ (navigoal|le site|la plateforme|votre service|vos services) /)))
    return rendre("frais de dossier", `Chercher, comparer, faire le test d'orientation et calculer un devis : c'est gratuit.\n\nLes frais de dossier sont de **${FRAIS_DOSSIER_TEXTE}**, une seule fois pour l'année scolaire et pour toute ta liste de vœux (10 au plus). Ils paient la vérification de ton dossier par un conseiller avant l'envoi aux écoles. **Ils ne sont pas remboursables**, même en cas de refus de l'école ou du visa.`, { liens: [{ libelle: "Voir comment ça marche", chemin: "/pourquoi/" }], suggestions: ["Quelles pièces faut-il ?", "Quelles bourses pour moi ?"] });

  // 7. Bourses.
  if (dit(/ (bourse|bourses|boursier|boursiere|anbg|amci|financement|prise en charge) /)) {
    const b = (o.bourses(pays ?? "") as unknown as { bourses: { nom: string; organisme: string }[] }).bourses;
    return rendre("bourses", `Voici les bourses publiques que nous suivons${pays ? ` (pays de départ : ${nomPays(pays)})` : ""} :\n${b.map((x) => `- **${x.nom}** : ${x.organisme}`).join("\n")}\n\nDes écoles privées annoncent aussi leurs propres bourses ou réductions, souvent selon les résultats du bac. Conditions, pièces et dates sont sur la page Bourses.`, { liens: [{ libelle: "Voir toutes les bourses", chemin: "/bourses/" }], suggestions: ["Écoles les moins chères", "Combien ça coûte ?"] });
  }

  // 8. Visa et séjour.
  if (dit(/ (visa|visas|carte de sejour|passeport|ambassade|consulat|aevm|entrer au maroc) /)) {
    const texte = pays ? `**${nomPays(pays)}** : ${visaDestination("MA", pays).replace(/^[SV](?=[a-z])/, (c) => c.toLowerCase())}.` : "Cela dépend de ta nationalité : dis-moi ton pays et je te donne la règle.";
    return rendre("visa", `${texte}\n\nLa carte de séjour étudiant se demande sur place, après l'arrivée. Les règles changent : vérifie toujours auprès du consulat du Maroc avant d'acheter ton billet.`, { liens: [{ libelle: "Guide visa et séjour", chemin: "/ressources/visa-carte-de-sejour/" }] });
  }

  // 9. Voyage et accueil.
  if (dit(/ (billet|avion|vol|aeroport|accueil a l|assurance voyage|navitravel) /) && !sujet?.includes("aeronautiques"))
    return rendre("voyage", "NaviTravel, notre service voyage, s'occupe du billet, du visa, de l'accueil à l'arrivée et de l'assurance. Tu décris ton besoin et tu reçois un devis, sans frais.", { liens: [{ libelle: "Demander un devis voyage", chemin: "/navitravel/" }] });

  // 10. Logement.
  if (dit(/ (logement|logements|loger|loyer|loyers|appartement|studio|colocation|coloc|chambre|residence|residences|internat|navilease|dormir) /)) {
    const l = await o.chercherLogements({ ville, budget_max_mad: null });
    const res = residencesEtudiantes.filter((r) => (!ville || norm(r.ville) === norm(ville)) && r.a_partir_de && !reservee(r)).slice(0, 3);
    const parts = [];
    if (l.total) parts.push(`${l.total} logement${l.total > 1 ? "s" : ""} sur Navilease${ville ? ` à ${ville}` : ""} :\n${l.logements.slice(0, 3).map((h) => `- **${h.titre}** (${h.ville}) : ${h.devise === "MAD" ? prix(h.loyer) : formatMontant(h.loyer, h.devise)} par mois`).join("\n")}`);
    if (res.length) parts.push(`Résidences étudiantes${ville ? ` à ${ville}` : ""} :\n${res.map((r) => `- **${r.nom}** (${r.ville}) : à partir de ${prix(r.a_partir_de!)} par mois`).join("\n")}\nRéservation sur le site officiel de chaque résidence.`);
    if (!parts.length) parts.push(`Je n'ai pas de logement publié${ville ? ` à ${ville}` : ""} pour l'instant. Regarde le guide pour chercher au bon endroit et éviter les arnaques.`);
    return rendre("logement", parts.join("\n\n"), { liens: [{ libelle: "Voir les logements", chemin: l.page_liste }, { libelle: "Résidences étudiantes", chemin: "/navilease/residences/" }, { libelle: "Guide du logement", chemin: "/ressources/logement-etudiant/" }] });
  }

  // 10 bis. Questions fréquentes dont la réponse est déjà écrite sur le site (guides, page Parents).
  if (dit(/ (travailler|travail|job|jobs|boulot) /) && dit(/ (etudiant|etudiante|etudes|etudiants|en meme temps|pendant|sur place|petit) /)) return rendre("travail", "Le travail étudiant n'est pas autorisé officiellement au Maroc ; les stages conventionnés le sont. Prévois donc un budget complet avant le départ.", { liens: [{ libelle: "Guide du budget étudiant", chemin: "/ressources/budget-etudiant/" }], suggestions: ["Combien ça coûte ?", "Quelles bourses pour moi ?"] });
  if (dit(/ (reconnu|reconnus|reconnue|reconnues|homologue|homologues|homologation|equivalence|equivalences|accredite|accreditee|valable|label|labels) /) && !ecole && !sujet) return rendre("reconnaissance", `Chaque école affiche son statut officiel au Maroc : reconnu par l'État, diplômes homologués, ou établissement autorisé (diplôme de l'établissement). Regarde ce label avant de choisir.\n\nPour l'équivalence ${pays ? `(${nomPays(pays)})` : "dans ton pays"}, renseigne-toi auprès du ministère de l'Enseignement supérieur.`, { liens: [{ libelle: "Comprendre les labels", chemin: "/ressources/labels-reconnaissance-etat/" }, { libelle: "Écoles reconnues par l'État", chemin: "/etablissements/?label=reconnu_etat" }] });
  if (dit(/ (envoyer de l argent|transfert|transferts|transferer|compte bancaire|banque|banques|carte bancaire|western union) /) && !dit(/ (master|licence|bts|ecole|formation|devenir|metier) /)) return rendre("argent", "Le guide explique tout : cartes étrangères, portefeuilles mobiles, transferts depuis la zone CFA, plafonds et comptes bancaires au Maroc.", { liens: [{ libelle: "Guide banque et transferts", chemin: "/ressources/argent-banque-paiement-maroc/" }] });
  if (dit(/ (tram|tramway|bus|train|taxi|se deplacer) /)) return rendre("transport", "Trams, bus, trains et abonnements étudiants : le guide donne les réseaux ville par ville et les prix relevés.", { liens: [{ libelle: "Guide des transports", chemin: "/ressources/transport-etudiant-maroc/" }] });

  if (dit(/ (combien de temps|combien d annees|duree|dure|durent) /) || (dit(/ (c est quoi|que veut dire|difference|signifie) /) && dit(/ (bts|dut|licence|bachelor|master|doctorat|bac\+\d) /))) {
    if (!sujet) return rendre("durée", "Après le bac, compte :\n- **BTS ou DUT** : 2 ans (bac+2)\n- **Licence ou bachelor** : 3 ans (bac+3)\n- **Master ou diplôme d'ingénieur** : 5 ans (bac+5)\n- **Médecine, pharmacie, dentaire** : 6 ans ou plus\n\nLa durée exacte est sur la fiche de chaque formation.", { liens: [{ libelle: "Voir les formations", chemin: "/formations/" }], suggestions: ["Informatique", "Commerce et gestion", "Santé"] });
  }
  if (!sujet && !ecole && dit(/ (je suis (un |une |le |la )?(parent|pere|mere|papa|maman|tuteur)|mon fils|ma fille|mon enfant|mes enfants|garant|tuteur) /)) return rendre("parents", "La page Parents réunit l'essentiel : coûts en F CFA, rôle du garant, paiements et suivi du dossier. Avec un compte parent relié à celui de votre enfant, vous suivez ses candidatures.", { liens: [{ libelle: "Page Parents", chemin: "/parents/" }, { libelle: "Calculer le budget", chemin: "/devis/" }], conseiller: true });

  const demandePrix = budget != null || dit(/ (prix|cout|couts|coute|coutent|couter|combien|cher|chers|chere|cheres|tarif|tarifs|budget|devis|scolarite|frais|abordable|abordables|economique|payer) /);
  const demandeInscription = dit(/ (inscrire|inscription|inscriptions|postuler|candidater|candidature|candidatures|admission|admissions|demarche|demarches|pieces|documents|papiers|date limite|dates limites|deposer|cloture|procedure|etapes) /);

  // 11. Le test et les hésitations.
  if (!sujet && !ecole && dit(/ (orientation|test|je ne sais pas|sais pas|j hesite|hesite|perdu|perdue|quoi faire|quel metier|quels metiers|m aider a choisir|aide moi a choisir) /))
    return rendre("orientation", "C'est normal d'hésiter. Commence par le test d'orientation : 10 questions, gratuit, et tu repars avec les métiers et les formations qui te ressemblent.\n\nTu peux aussi me dire une matière ou un domaine que tu aimes, par exemple « informatique » ou « santé ».", { liens: [{ libelle: "Faire le test", chemin: "/orientation/" }, { libelle: "Explorer les métiers", chemin: "/metiers/" }], suggestions: [...(serieDans(q, pays) ? [`Que faire avec un bac ${serieDans(q, pays)!.code} ?`] : []), "Informatique", "Commerce et gestion", "Santé"] });

  // 12. Comparer.
  if (dit(/ (comparer|compare|comparaison|comparateur|difference entre) /)) {
    const deux = etablissements.filter((x) => plat(x.sigle).trim().length >= 3 && q.includes(plat(x.sigle))).slice(0, 4);
    if (deux.length > 1) return rendre("comparer", `En bref :\n${deux.map((x) => `- **${x.sigle}** (${villesOf(x).join(", ")}) : ${x.label_libelle}, ${scolarite(x.id)}`).join("\n")}`, { etablissements: deux.map((x) => x.id), liens: [{ libelle: "Comparer en détail", chemin: "/comparateur/" }] });
    return rendre("comparer", "Le comparateur met les écoles côte à côte : label, ville, scolarité, formations. Donne-moi deux noms d'écoles et je te résume l'essentiel.", { liens: [{ libelle: "Ouvrir le comparateur", chemin: "/comparateur/" }] });
  }

  // 13. Prix d'une école.
  if (ecole && demandePrix && !demandeInscription) {
    // Total chiffré seulement si une formation est citée : d'une formation à l'autre, il change du simple au triple.
    const fid = sujet ? dansEcole(ecole, sujet)[0]?.id ?? null : null;
    if (!fid) return rendre("prix école", `**${ecole.sigle}** : ${scolarite(ecole.id)}.\n\nIl faut ajouter le logement, la vie quotidienne et le voyage : le devis fait le total pour la formation que tu choisis.`, { etablissements: [ecole.id], liens: [{ libelle: "Calculer mon devis", chemin: `/devis/?etab=${ecole.id}${pays ? `&o=${pays}` : ""}` }], suggestions: [`Comment s'inscrire à ${ecole.sigle} ?`, "Quelles bourses pour moi ?"] });
    const d = await o.estimerCout({ etablissement_id: ecole.id, formation_id: fid, pays_origine: pays, logement: null }, pays);
    if (!("erreur" in d)) return rendre("prix école", `**${ecole.sigle}** : ${scolarite(ecole.id)}.\n\nPour **${d.formation}** sur ${d.duree_annees} an${d.duree_annees > 1 ? "s" : ""}, avec le logement, la vie sur place et les voyages, compte **${Object.values(d.total_toute_la_formation).reverse()[0]}**. C'est une estimation : l'école confirme ses frais lors de la candidature.`, { devis: { etablissement_id: ecole.id, formation_id: fid, pays_origine: pays, logement: null }, liens: [{ libelle: "Personnaliser le devis", chemin: d.page_devis }] });
  }

  // 14. S'inscrire, pièces, dates.
  if (demandeInscription) {
    const cal = etatCalendrier(new Date(), await regleDefaut());
    const dates = cal.ouvert ? `Les candidatures pour la rentrée ${cal.rentree} sont ouvertes, en général jusqu'au ${dateLongue(cal.cloture)}. Certaines écoles fixent leurs propres dates.` : `Les candidatures pour la rentrée ${cal.rentree} ouvrent en général le ${dateLongue(cal.ouverture)}.`;
    if (dit(/ (date|dates|quand|cloture|limite) /)) return rendre("dates", `${dates}\n\nN'attends pas le dernier jour : il faut le temps de réunir tes pièces.`, { liens: [{ libelle: "Checklist de candidature", chemin: "/ressources/checklist-candidature/" }], suggestions: ["Quelles pièces faut-il ?", "Comment s'inscrire ?"] });
    if (dit(/ (pieces|documents|papiers) /)) return rendre("pièces", `Pour le dossier de base, prépare : pièce d'identité ou passeport, photo d'identité, acte de naissance et relevés de notes. Chaque école peut en demander d'autres : la liste exacte est sur sa fiche.\n\nTu déposes tout **une seule fois** dans « Mon dossier ». ${dates}`, { liens: [{ libelle: "Checklist de candidature", chemin: "/ressources/checklist-candidature/" }, ...(ecole ? [{ libelle: `Fiche ${ecole.sigle}`, chemin: `/etablissements/${ecole.id}/` }] : [])], suggestions: ["Comment s'inscrire ?", "Quels sont les frais de dossier ?"] });
    return rendre("inscription", `${ecole ? `Pour candidater à **${ecole.sigle}**, tout se fait ici.\n\n` : ""}1. Crée ton compte, c'est gratuit.\n2. Ajoute jusqu'à 10 formations à ta liste de vœux.\n3. Dépose tes pièces une seule fois et envoie ta liste.\n4. Règle les frais de dossier : ${FRAIS_DOSSIER_TEXTE}, une fois pour l'année, non remboursables.\n5. Un conseiller vérifie, puis transmet aux écoles.\n\n${dates}`, { liens: [...(ecole ? [{ libelle: `Formations de ${ecole.sigle}`, chemin: `/etablissements/${ecole.id}/` }] : []), user ? { libelle: "Ma liste de vœux", chemin: "/espace/candidatures/" } : { libelle: "Créer mon compte", chemin: "/inscription/" }], suggestions: ["Quelles pièces faut-il ?", "Quelles bourses pour moi ?"] });
  }

  // 15. Une école précise.
  if (ecole) {
    const toutes = ecole.formations.map((id) => formationById[id]).filter(Boolean);
    if (sujet) {
      const f = dansEcole(ecole, sujet);
      if (f.length) return rendre("école", `Oui, **${ecole.sigle}** (${villesOf(ecole).join(", ")}) propose dans ce domaine :\n${f.slice(0, 5).map((x) => `- **${x.intitule}** (${x.duree_annees} ans)`).join("\n")}\n\n${scolarite(ecole.id).replace(/^s/, "S")}.`, { etablissements: [ecole.id], formation_id: f[0].id, liens: [{ libelle: "Voir la formation", chemin: `/formations/${f[0].id}/?etab=${ecole.id}` }], suggestions: [`Comment s'inscrire à ${ecole.sigle} ?`] });
      return rendre("école", `Je ne trouve pas ce domaine dans les formations de **${ecole.sigle}** sur Navigoal. Sa fiche donne la liste complète.`, { etablissements: [ecole.id], suggestions: ["Et dans les autres écoles ?"] });
    }
    const f = toutes;
    return rendre("école", `**${ecole.sigle}**, ${ecole.nom} (${villesOf(ecole).join(", ")}).\n- ${ecole.label_libelle}\n- ${scolarite(ecole.id).replace(/^s/, "S")}\n- ${f.length} formation${f.length > 1 ? "s" : ""}${f.length ? `, dont ${f.slice(0, 3).map((x) => x.intitule).join(" ; ")}` : ""}`, { etablissements: [ecole.id], suggestions: [`Combien coûte ${ecole.sigle} ?`, `Comment s'inscrire à ${ecole.sigle} ?`] });
  }

  // 16. Que faire avec telle série du bac ?
  const serie = serieDans(q, pays);
  if (serie && !sujet) {
    const f = formations.filter((x) => (x.series_recommandees[serie.pays] ?? []).includes(serie.id) && x.etablissements.length).sort((a, b) => b.etablissements.length - a.etablissements.length).slice(0, 6);
    if (f.length) return rendre("série", `Avec un bac ${serie.code} (${serie.intitule}), ces formations te sont conseillées, et des écoles au Maroc les proposent :\n${f.map((x) => `- **${x.intitule}** (${x.etablissements.length} école${x.etablissements.length > 1 ? "s" : ""})`).join("\n")}\n\nLaquelle t'attire le plus ?`, { liens: [{ libelle: "Faire le test d'orientation", chemin: "/orientation/" }, { libelle: "Toutes les formations", chemin: "/formations/" }], suggestions: f.slice(0, 3).map((x) => x.intitule.slice(0, 58)) });
  }

  // 17. Un métier ou un domaine : formations, puis écoles (au moins cher si le budget compte).
  const visee = sujet ?? (surFormation ? surFormation.intitule : null);
  if (visee) {
    let r = await chercher(visee, { ville, niveau, parPrix: demandePrix, budget });
    const elargi = !r.total && (ville || niveau);
    if (elargi) r = await chercher(visee, { parPrix: demandePrix, budget });
    if (r.total) {
      const f = surFormation ? r.formations.find((x) => x.id === surFormation.id) ?? r.formations[0] : r.formations[0];
      const dansBudget = budget ? f.etablissements.filter((x) => (o.fraisPublies(x.id)?.min ?? Infinity) <= budget) : f.etablissements;
      const ecoles = (dansBudget.length ? dansBudget : f.etablissements).slice(0, 3);
      const m = metierDit();
      const intro = elargi ? `Je n'ai rien trouvé ${ville ? `à ${ville} ` : "à ce niveau "}pour ce domaine. Voici ce qui existe ailleurs au Maroc.\n\n` : budget && !dansBudget.length ? `Aucune école de ce domaine ne publie de scolarité sous ${montant!.texte} par an. Les plus proches :\n\n` : "";
      const autres = r.formations.filter((x) => x.id !== f.id).slice(0, 3);
      return rendre("formation", `${intro}**${f.intitule}** : ${f.duree_annees} an${f.duree_annees > 1 ? "s" : ""}, ${f.nb_etablissements} école${f.nb_etablissements > 1 ? "s" : ""}${ville && !elargi ? ` à ${ville}` : ""}. ${m && m.formations.includes(f.id) ? `C'est une voie vers le métier « ${m.nom} ». ` : ""}\n${ecoles.map((x) => `- **${x.sigle}** (${x.villes.join(", ")}${part(x)}) : ${scolarite(x.id)}`).join("\n")}\n\nCe sont les tarifs de départ de chaque école, toutes formations confondues.${autres.length ? `\n\nAussi dans ce domaine : ${autres.map((x) => x.intitule).join(" ; ")}.` : ""}`,
        { etablissements: ecoles.map((x) => x.id), formation_id: f.id, liens: [{ libelle: "Voir la formation", chemin: f.page }, ...(serie ? [] : [{ libelle: "Toutes les formations", chemin: "/formations/" }])], suggestions: [demandePrix ? "Quelles bourses pour moi ?" : "Et les moins chères ?", ville ? "Trouver un logement" : "Et à Casablanca ?", "Comment s'inscrire ?"] });
    }
  }

  if (sujet) {
    const m = metierDit();
    return rendre("sans école", "Aucune école de notre catalogue ne propose cette formation pour l'instant. Regarde la fiche métier pour les autres voies, ou demande à un conseiller.", { liens: m ? [{ libelle: `Fiche : ${m.nom}`.slice(0, 40), chemin: `/metiers/${m.id}/` }] : [], conseiller: true });
  }

  // 18. Des écoles par ville ou par budget.
  const demandeEcoles = dit(/ (ecole|ecoles|universite|universites|etablissement|etablissements|fac|facs|institut|instituts) /);
  if (ville || budget || (demandeEcoles && (demandePrix || dit(/ (quelles|quels|liste|toutes|meilleure|meilleures|meilleur|trouver|cherche) /)))) {
    const r = await o.chercherEtablissements({ texte: null, pays: null, ville, label: null, formation_id: null, limite: 4, tri: demandePrix ? "prix" : null, budget_annuel_max_mad: budget });
    const l = r.etablissements.filter((x) => !demandePrix || o.fraisPublies(x.id)).slice(0, 4);
    if (l.length) return rendre("écoles", `${r.total} école${r.total > 1 ? "s" : ""}${ville ? ` à ${ville}` : ""}${budget ? ` avec une scolarité publiée sous ${montant!.texte} par an` : ""}.${demandePrix ? " Les moins chères parmi celles qui publient leurs tarifs :" : " Par exemple :"}\n${l.map((x) => `- **${x.sigle}** (${x.villes.join(", ")}${part(x)}) : ${scolarite(x.id)}`).join("\n")}\n\nDis-moi le domaine qui t'intéresse et je précise.`, { etablissements: l.map((x) => x.id), liens: [{ libelle: "Voir les écoles", chemin: r.page_liste }, ...(ville ? [{ libelle: `Étudier à ${ville}`.slice(0, 40), chemin: `/villes/${slugVille(ville)}/` }] : [])], suggestions: ["Informatique", "Commerce et gestion", "Combien ça coûte ?"] });
    if (budget) return rendre("écoles", `Aucune école${ville ? ` à ${ville}` : ""} ne publie de scolarité sous ${montant!.texte} par an. Beaucoup d'écoles ne publient pas leurs tarifs, et des bourses existent : un conseiller peut t'aider à trouver une solution.`, { conseiller: true, liens: [{ libelle: "Voir les bourses", chemin: "/bourses/" }], suggestions: ["Écoles les moins chères"] });
  }

  // 19. Le coût, en général.
  if (demandePrix) {
    const r = await o.chercherEtablissements({ texte: null, pays: null, ville: null, label: null, formation_id: null, limite: 1, tri: "prix" });
    const min = r.etablissements[0] ? o.fraisPublies(r.etablissements[0].id)?.min : null;
    return rendre("prix", `Tout dépend de l'école, de la ville et du logement.${min ? ` La scolarité publiée démarre à **${prix(min)}** par an.` : ""} Il faut y ajouter le logement, la vie quotidienne et le voyage.\n\nLe devis calcule tout, poste par poste, dans ta monnaie. Donne-moi une école, un domaine ou ton budget annuel et je précise.`, { liens: [{ libelle: "Calculer mon devis", chemin: "/devis/" }, { libelle: "Voir les bourses", chemin: "/bourses/" }], suggestions: ["Écoles les moins chères", "Quelles bourses pour moi ?"] });
  }
  if (dit(/ (formation|formations|filiere|filieres|metier|metiers|etudier|etudes|ecole|ecoles) /) && mots(question).length <= 8)
    return rendre("choisir", "On va trouver. Quel domaine t'attire ? Dis-moi par exemple « informatique », « droit », « santé » ou « génie civil ». Tu peux ajouter une ville ou ton budget.", { liens: [{ libelle: "Voir les formations", chemin: "/formations/" }, { libelle: "Faire le test d'orientation", chemin: "/orientation/" }], suggestions: ["Informatique", "Santé", "Que faire avec un bac D ?"] });

  // 20. Les pages rédigées du site (guides, page Parents, conditions) ; le passage doit vraiment parler de la question.
  const clefs = mots(question).filter((m) => m.length > 3 && !COURANTS.has(m)).map((m) => m.slice(0, 6));
  const doc = chercherDocuments(question, 6).find((d) => PAGES.test(d.chemin) && clefs.length && clefs.filter((c) => plat(`${d.section} ${d.texte}`).includes(` ${c}`)).length >= Math.max(1, Math.ceil(clefs.length * 0.6)));
  if (doc) return rendre("page", `Voici ce que dit notre page « ${doc.titre} » :\n\n${debutPhrases(doc.texte, 380)}`, { liens: [{ libelle: "Lire la page", chemin: doc.page }], conseiller: true });

  return rendre("non compris", "Je n'ai pas bien compris ta question. Essaie avec un mot simple : un métier, une école, une ville, un prix ou une démarche. Sinon, un conseiller te répond.", { conseiller: true, suggestions: MENU });
}
