// Freins d'une recommandation : ce qui, en dehors du profil RIASEC, rend une piste moins réaliste pour
// CET élève — la série de son bac, la durée d'études qu'il accepte, son budget annuel.
//
// Pourquoi minorer et non filtrer (décision du 20/12/2026) : un élève de série A1 qui rêve d'ingénierie
// doit voir le métier, et voir pourquoi il est difficile d'accès ; une bourse, une réduction ou une
// passerelle peuvent lever un frein. Masquer la piste la lui cacherait sans la lui expliquer. On garde
// donc la piste, on baisse son rang, et on dit le frein en toutes lettres.
//
// Les coefficients classent par difficulté réelle, mesurée par ce qui arrête un projet au Gabon :
// le budget d'abord (rien ne le contourne sans bourse), la série ensuite (un dossier hors série passe
// parfois), la durée enfin (c'est une préférence, pas un mur).

export const FREINS = ["budget", "serie", "duree"] as const;
export type Frein = (typeof FREINS)[number];

export const PENALITE: Record<Frein, number> = { budget: 0.8, serie: 0.85, duree: 0.9 };

/** Étiquette courte, pour une pastille sur une carte. */
export const COURT_FREIN: Record<Frein, string> = {
  budget: "Au-dessus de ton budget",
  serie: "Hors de ta série",
  duree: "Plus long que prévu",
};

export const LIBELLE_FREIN: Record<Frein, string> = {
  budget: "Au-dessus du budget que tu as indiqué",
  serie: "Ta série du bac n'est pas dans les séries conseillées",
  duree: "Plus long que la durée d'études que tu envisages",
};

/** Score (0-100) minoré par chaque frein, dans l'ordre. Sans frein, le score ne bouge pas. */
export function appliquerFreins(score: number, freins: readonly Frein[]): number {
  return Math.round(freins.reduce((s, f) => s * PENALITE[f], score));
}

/**
 * La série du bac de l'élève est-elle conseillée pour cette formation ?
 * Vrai quand l'élève n'a pas renseigné sa série, ou quand la formation n'en conseille aucune :
 * dans le doute on n'invente pas de frein.
 */
export function serieConseillee(series: Record<string, string[]> | undefined, serie: string | null | undefined): boolean {
  if (!serie) return true;
  const toutes = Object.values(series ?? {}).flat();
  return toutes.length === 0 || toutes.includes(serie);
}

/** La durée de la formation tient-elle dans ce que l'élève accepte ? Sans préférence, oui. */
export function dureeAcceptable(duree: number | null | undefined, max: number | null | undefined): boolean {
  if (!max || !duree) return true;
  return duree <= max;
}

/**
 * Le budget annuel de l'élève (scolarité + vie, converti en dirhams) couvre-t-il cette école ?
 * `coutAnnuel` est la somme la plus basse défendable : scolarité publiée par l'école + coût de la vie
 * le plus économe de sa ville. Sans scolarité publiée (67 écoles sur 103), on ne tranche pas : le
 * référentiel ne donnerait qu'une fourchette par type d'établissement, et une fourchette ne sert pas
 * à refuser une école à un élève.
 */
export function budgetSuffisant(budgetMad: number | null | undefined, coutAnnuel: number | null | undefined): boolean {
  if (!budgetMad || coutAnnuel == null) return true;
  return budgetMad >= coutAnnuel;
}
