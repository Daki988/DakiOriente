// Questionnaire d'orientation RIASEC (version lycée). Chaque choix renforce un ou deux profils :
// 2 points au premier code, 1 au second.
//
// ÉQUILIBRE (19/12/2026) : chaque dimension doit rester atteignable au MÊME maximum, sinon le test penche.
// Avant correction : R 14 · I 18 · A 14 · S 16 · E 14 · C 12 — « Investigateur » pouvait marquer 50 % de plus
// que « Conventionnel », donc le test sur-recommandait la recherche et l'analyse, et sous-recommandait la
// gestion. Après : 15 pour les six. En ajoutant ou modifiant une question, revérifier avec
// `npm run test -- orientation` (le test « équilibre du questionnaire » échoue si l'écart revient).
// Photos : Pexels (licence libre), crédits dans public/images/credits-orientation.json.
export type Choice = { t: string; icon: string; codes: string[]; img?: string };
export type Question = { q: string; choices: Choice[] };

const img = (id: string) => `/images/orientation/${id}.webp`;

export const QUESTIONS: Question[] = [
  { q: "Quelle activité préfères-tu ?", choices: [
    { t: "Travailler en équipe sur des projets", icon: "users", codes: ["S", "E"], img: img("9429550") },
    { t: "Résoudre des problèmes techniques", icon: "cpu", codes: ["R", "I"], img: img("11679118") },
    { t: "Exprimer ma créativité", icon: "palette", codes: ["A"], img: img("3880749") },
    { t: "Organiser et planifier des activités", icon: "clipboard-list", codes: ["C", "E"], img: img("19915770") } ] },
  { q: "Pendant ton temps libre, tu préfères…", choices: [
    { t: "Bricoler, réparer, construire", icon: "wrench", codes: ["R"], img: img("11242855") },
    { t: "Lire, me documenter, comprendre", icon: "book-open", codes: ["I", "C"], img: img("6550399") },
    { t: "Dessiner, écrire, faire de la musique", icon: "music", codes: ["A"], img: img("20576428") },
    { t: "Aider les autres, faire du bénévolat", icon: "heart-handshake", codes: ["S"], img: img("6646770") } ] },
  { q: "Quelle matière t'attire le plus ?", choices: [
    { t: "Mathématiques", icon: "sigma", codes: ["I", "C"], img: img("6238297") },
    { t: "Sciences de la vie (SVT), physique-chimie", icon: "leaf", codes: ["I", "S"], img: img("3938022") },
    { t: "Français, langues, philosophie", icon: "languages", codes: ["A", "S"], img: img("31245740") },
    { t: "Économie, gestion", icon: "chart-line", codes: ["E", "C"], img: img("7173026") } ] },
  { q: "Dans un projet de groupe, ton rôle naturel est…", choices: [
    { t: "Le leader qui motive l'équipe", icon: "megaphone", codes: ["E"], img: img("6172586") },
    { t: "L'analyste qui vérifie les données", icon: "search", codes: ["C", "I"], img: img("6592678") },
    { t: "Le créatif qui propose des idées", icon: "lightbulb", codes: ["A"], img: img("6925422") },
    { t: "Celui qui fabrique et met en œuvre", icon: "hammer", codes: ["R"], img: img("16850260") } ] },
  { q: "Quel environnement de travail te plaît ?", choices: [
    { t: "Un bureau calme et bien organisé", icon: "briefcase", codes: ["C"], img: img("5240008") },
    { t: "Le terrain, en plein air", icon: "mountain", codes: ["R"], img: img("34526422") },
    { t: "Un laboratoire ou un atelier technique", icon: "flask-conical", codes: ["R", "I"], img: img("3825580") },
    { t: "Au contact du public", icon: "users", codes: ["E", "S"], img: img("6592729") } ] },
  { q: "Qu'est-ce qui te rendrait le plus fier·e ?", choices: [
    { t: "Soigner ou accompagner quelqu'un", icon: "stethoscope", codes: ["S"], img: img("33055499") },
    { t: "Créer mon entreprise", icon: "rocket", codes: ["E"], img: img("3861923") },
    { t: "Inventer une solution technique", icon: "cpu", codes: ["I", "R"], img: img("442151") },
    { t: "Gérer un budget sans erreur", icon: "calculator", codes: ["C"], img: img("8296974") } ] },
  { q: "Tu dois apprendre quelque chose de nouveau :", choices: [
    { t: "Je teste directement en pratiquant", icon: "hand", codes: ["R"], img: img("1154089") },
    { t: "Je lis et je prends des notes structurées", icon: "notebook-pen", codes: ["C", "I"], img: img("9158712") },
    { t: "J'en discute avec d'autres", icon: "message-circle", codes: ["S"], img: img("34162714") },
    { t: "J'imagine ma propre façon de faire", icon: "sparkles", codes: ["A"], img: img("5682054") } ] },
  { q: "Quel métier te fait rêver ?", choices: [
    { t: "Ingénieur·e ou architecte", icon: "hard-hat", codes: ["R", "I"], img: img("37198875") },
    { t: "Médecin, infirmier·e, psychologue", icon: "stethoscope", codes: ["S", "I"], img: img("4989174") },
    { t: "Chef·fe d'entreprise, commercial·e", icon: "trending-up", codes: ["E", "C"], img: img("9301840") },
    { t: "Artiste, designer, journaliste", icon: "palette", codes: ["A"], img: img("36707740") } ] },
  { q: "Quelle qualité te décrit le mieux ?", choices: [
    { t: "Rigoureux·se", icon: "list-checks", codes: ["C"], img: img("7428866") },
    { t: "Curieux·se", icon: "telescope", codes: ["I", "A"], img: img("11025018") },
    { t: "Persuasif·ve", icon: "megaphone", codes: ["E"], img: img("3861811") },
    { t: "À l'écoute", icon: "ear", codes: ["S"], img: img("5234504") } ] },
  { q: "Un week-end idéal, c'est…", choices: [
    { t: "Un match ou une randonnée", icon: "mountain", codes: ["R"], img: img("19416414") },
    { t: "Un atelier créatif ou un concert", icon: "music", codes: ["A"], img: img("3880749") },
    { t: "Organiser un événement associatif", icon: "calendar-check", codes: ["E", "S"], img: img("6646770") },
    { t: "Un documentaire ou un jeu de logique", icon: "brain", codes: ["I"], img: img("6238297") } ] },
];

export const CODES_RIASEC = ["R", "I", "A", "S", "E", "C"] as const;

/** Points atteignables par dimension (identique pour les six : voir la note d'équilibre en tête de fichier). */
export const MAX_DIM = 15;

/**
 * Le profil annoncé est bâti sur les deux dimensions de tête. Mesuré le 19/12/2026 sur 20 000 passations
 * simulées : la 2e et la 3e dimension sont à égalité dans 27,7 % des cas et séparées d'un seul point dans
 * 38,8 % — soit deux tiers de profils que la réponse à une seule question suffirait à changer. On le dit,
 * au lieu d'annoncer « Artistique / Social » avec aplomb sur un point d'écart.
 */
export function profilTranche(scores: Record<string, number>) {
  const tri = [...CODES_RIASEC].sort((a, b) => (scores[b] ?? 0) - (scores[a] ?? 0));
  const ecart = (scores[tri[1]] ?? 0) - (scores[tri[2]] ?? 0);
  // Les scores affichés vont de 25 à 100 : un point du questionnaire en vaut 75 / MAX_DIM, soit 5.
  return { tranche: ecart > 75 / MAX_DIM, premier: tri[0], second: tri[1], alternative: tri[2], ecart };
}

/** En dessous de ce temps moyen par question, on considère que l'élève n'a pas pu lire. */
export const SECONDES_MIN_PAR_QUESTION = 2;

/**
 * Les réponses ont-elles l'air données au hasard ? (20/12/2026)
 *
 * Deux signes seulement, retenus parce qu'ils ne se déclenchent presque jamais sur un élève sérieux :
 *  1) le test a été bouclé plus vite qu'il n'est possible de lire les questions ;
 *  2) l'élève a coché la même position (la 1re, la 2e…) à presque toutes les questions.
 *
 * Une question de CONTRÔLE (reprendre la question 1 autrement et comparer les deux réponses) a été écrite,
 * mesurée puis RETIRÉE : sur 20 000 passations simulées elle repérait 74,9 % des réponses au hasard, mais
 * accusait aussi 24,8 % des élèves parfaitement cohérents — trois alertes sur quatre auraient été fausses.
 * Cause : les quatre options de la question 1 n'ont que S, R, A et C comme code dominant, donc un élève dont
 * la dimension de tête est I ou E répond arbitrairement aux deux. La corriger demandait de réécrire la
 * question 1, qui est notée et dont l'équilibre vient d'être réglé. Une alerte fausse coûte cher : elle dit
 * à un élève sérieux de recommencer. Ne pas réintroduire ce signal sans le mesurer à nouveau.
 *
 * Aucun des deux signes restants ne prouve quoi que ce soit — on ne refuse donc jamais le résultat : on le
 * dit à l'élève et on lui propose de recommencer. Un résultat douteux présenté comme sûr est pire qu'un
 * résultat refait.
 *
 * `secondes` : durée réelle de la passation, mesurée par le navigateur et enregistrée avec le résultat.
 * Absente (passation d'avant le 20/12/2026, ou reprise d'un test commencé lors d'une autre visite), le
 * signe de vitesse ne joue pas.
 */
export function fiabilite(answers: (number | null)[], secondes?: number | null) {
  const raisons: string[] = [];
  const repondues = answers.filter((x) => x != null) as number[];
  if (secondes != null && secondes > 0 && repondues.length > 0 && secondes < SECONDES_MIN_PAR_QUESTION * repondues.length)
    raisons.push("test bouclé trop vite pour avoir lu les questions");
  if (repondues.length >= 8) {
    const parPosition = new Map<number, number>();
    for (const x of repondues) parPosition.set(x, (parPosition.get(x) ?? 0) + 1);
    const plusFrequente = Math.max(...parPosition.values());
    if (plusFrequente / repondues.length >= 0.8) raisons.push("presque toujours la même position cochée");
  }
  return { fiable: raisons.length === 0, raisons };
}

// ---------------------------------------------------------------------------
// Aisance perçue (20/12/2026)
//
// Les dix questions ci-dessus ne mesurent qu'une chose : ce qui INTÉRESSE l'élève. Holland distingue
// l'intérêt du sentiment de compétence, et les deux ne vont pas toujours ensemble : un élève peut aimer
// les sciences sans se sentir capable, ou tenir des comptes sans y prendre plaisir. Six items, un par
// dimension, trois niveaux.
//
// DÉCISION : l'aisance n'entre PAS dans les recommandations (`recommend()` de services/orientation.ts
// n'en sait rien). À 16 ans, « je me sens à l'aise » mesure surtout la confiance en soi, pas la capacité ;
// elle est connue pour être tirée vers le bas chez les filles sur les items techniques. La laisser minorer
// une piste reviendrait à écarter des élèves des filières où on leur a appris à se croire moins bonnes.
// Elle sert à deux choses, toutes deux dites en clair à l'élève :
//  1) départager les deux pistes quand le profil n'est pas tranché (voir `trancherParAisance`) ;
//  2) nommer les écarts « ça t'intéresse mais tu ne t'y sens pas prêt·e » — qui est exactement ce que des
//     études servent à combler (`ecartsAisance`).

/** Item d'aisance : une phrase concrète rattachée à UNE dimension. */
export type ItemAisance = { code: (typeof CODES_RIASEC)[number]; t: string; icon: string };

export const AISANCE: ItemAisance[] = [
  { code: "R", t: "Me servir d'outils, démonter un appareil et le remonter", icon: "wrench" },
  { code: "I", t: "Chercher pourquoi quelque chose ne marche pas, jusqu'à comprendre", icon: "brain" },
  { code: "A", t: "Inventer quelque chose à partir de rien : un dessin, un texte, un morceau", icon: "palette" },
  { code: "S", t: "Réexpliquer une leçon à quelqu'un qui n'a pas compris", icon: "heart-handshake" },
  { code: "E", t: "Parler devant la classe, convaincre, entraîner un groupe", icon: "megaphone" },
  { code: "C", t: "Tenir des comptes, classer, ne rien oublier dans une liste", icon: "clipboard-list" },
];

/** Les trois niveaux proposés. `v` est ce qui est enregistré. */
export const NIVEAUX = [
  { v: 0, t: "Pas vraiment" },
  { v: 1, t: "Un peu" },
  { v: 2, t: "Oui, à l'aise" },
] as const;

/** Réponses d'aisance : une note de 0 à 2 par dimension. Les dimensions non répondues sont absentes. */
export type Aisance = Partial<Record<(typeof CODES_RIASEC)[number], number>>;

export const AISANCE_MAX = 2;

/**
 * Profil non tranché (la 2e et la 3e dimension se tiennent en un point) : l'aisance départage, et on le dit.
 * Un profil tranché n'est jamais touché — l'intérêt reste la mesure, l'aisance n'est qu'un départage.
 */
export function trancherParAisance(scores: Record<string, number>, aisance?: Aisance | null) {
  const base = profilTranche(scores);
  if (base.tranche || !aisance) return { ...base, departage: false as const };
  const a = aisance[base.second as (typeof CODES_RIASEC)[number]];
  const b = aisance[base.alternative as (typeof CODES_RIASEC)[number]];
  if (a == null || b == null || b <= a) return { ...base, departage: false as const };
  return { ...base, second: base.alternative, alternative: base.second, departage: true as const };
}

/**
 * Dimensions qui intéressent l'élève sans qu'il s'y sente prêt : intérêt dans les trois premières places
 * et aisance au plus « un peu ». C'est ce qu'une formation apprend — le dire évite qu'un élève raye une
 * piste parce qu'il ne sait pas encore la faire.
 */
export function ecartsAisance(scores: Record<string, number>, aisance?: Aisance | null) {
  if (!aisance) return [];
  const tri = [...CODES_RIASEC].sort((x, y) => (scores[y] ?? 0) - (scores[x] ?? 0)).slice(0, 3);
  return tri.filter((c) => (aisance[c] ?? AISANCE_MAX) < AISANCE_MAX);
}
