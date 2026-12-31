// Calendrier des candidatures (décembre 2026) : calculs purs, partagés par le serveur et les tests.
// Par défaut, l'année universitaire marocaine : candidatures pour la rentrée de septembre R ouvertes du
// 1er octobre R-1 au 31 juillet R (après les résultats du bac et du rattrapage, avant la rentrée).
// Chaque école peut fixer ses propres dates pour une rentrée ; l'équipe Navigoal aussi, pour elle.

export type JourMois = { mois: number; jour: number };
export type RegleDefaut = { ouverture: JourMois; cloture: JourMois };
export type DatesEcole = Record<string, { ouverture: string; cloture: string }>;
export type Fenetre = { rentree: number; ouverture: string; cloture: string; personnalise: boolean };
export type EtatCalendrier = Fenetre & { ouvert: boolean; avant: boolean };

export const REGLE_MAROC: RegleDefaut = { ouverture: { mois: 10, jour: 1 }, cloture: { mois: 7, jour: 31 } };

const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
/** Début du jour d'ouverture et fin du jour de clôture, à l'heure du Maroc (UTC+1). */
export const debutJour = (d: string) => new Date(`${d}T00:00:00+01:00`);
export const finJour = (d: string) => new Date(`${d}T23:59:59+01:00`);
export const dateValide = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(debutJour(d).getTime()) && debutJour(d).toISOString().slice(0, 10) <= d;

/** Fenêtre de la rentrée R : dates de l'école si elle en a fixé, sinon la règle par défaut. */
export function fenetre(rentree: number, regle: RegleDefaut = REGLE_MAROC, ecole: DatesEcole = {}): Fenetre {
  const p = ecole[String(rentree)];
  if (p && dateValide(p.ouverture) && dateValide(p.cloture)) return { rentree, ouverture: p.ouverture, cloture: p.cloture, personnalise: true };
  return { rentree, ouverture: iso(rentree - 1, regle.ouverture.mois, regle.ouverture.jour), cloture: iso(rentree, regle.cloture.mois, regle.cloture.jour), personnalise: false };
}

/**
 * État du calendrier à la date `d` : la première rentrée dont la clôture n'est pas passée (cette année ou la
 * suivante). `ouvert` si les candidatures sont reçues ; `avant` si elles n'ont pas encore ouvert.
 */
export function etatCalendrier(d: Date, regle: RegleDefaut = REGLE_MAROC, ecole: DatesEcole = {}): EtatCalendrier {
  const an = Number(new Date(d.getTime() + 3600e3).toISOString().slice(0, 4));
  for (const r of [an, an + 1, an + 2]) {
    const f = fenetre(r, regle, ecole);
    if (d <= finJour(f.cloture)) {
      const avant = d < debutJour(f.ouverture);
      return { ...f, ouvert: !avant, avant };
    }
  }
  const f = fenetre(an + 2, regle, ecole);
  return { ...f, ouvert: false, avant: true };
}

// Une date sans heure : affichée telle quelle, à midi UTC. Avec le fuseau du Maroc, un serveur dont la base des
// fuseaux est récente (Maroc à l'heure GMT) affichait la veille (30 juillet au lieu du 31).
export const dateLongue = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
