// Où l'élève se voit travailler après ses études (20/12/2026).
//
// Posée une fois, à la fin du test d'orientation, et modifiable dans le profil. C'est la question que les
// familles posent en premier au conseiller, et nous n'en savions rien : un élève qui veut rentrer au Gabon
// et un élève qui veut rester au Maroc n'ont ni les mêmes démarches, ni les mêmes diplômes à viser.
//
// DÉCISION : cette réponse NE CHANGE AUCUN CLASSEMENT. Il faudrait, pour cela, savoir quels métiers
// recrutent dans quel pays, et nous n'avons aucune donnée de marché de l'emploi par pays — faire bouger
// les recommandations dessus reviendrait à inventer. Elle est transmise à qui peut s'en servir : Navi,
// qui en tient compte dans la conversation, et le conseiller, qui la lit dans le dossier de l'élève.
// Le jour où une source fiable existera (ministères du Travail, ONEM), ce sera le moment de la rouvrir.

export const APRES_ETUDES = [
  { v: "origine", t: "Rentrer travailler dans mon pays" },
  { v: "etudes", t: "Rester travailler dans mon pays d'études" },
  { v: "ailleurs", t: "Partir dans un autre pays" },
  { v: "indecis", t: "Je ne sais pas encore" },
] as const;

export type ApresEtudes = (typeof APRES_ETUDES)[number]["v"];

export const APRES_ETUDES_VALEURS = APRES_ETUDES.map((o) => o.v) as readonly string[];

/** Libellé d'une réponse, ou null si la valeur est absente ou inconnue (ancien enregistrement). */
export function libelleApresEtudes(v?: string | null) {
  return APRES_ETUDES.find((o) => o.v === v)?.t ?? null;
}
