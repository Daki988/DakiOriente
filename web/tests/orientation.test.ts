// Garde-fous du test d'orientation (19/12/2026).
//
// Deux défauts mesurés puis corrigés ce jour-là :
//  1. le questionnaire penchait — « Investigateur » était atteignable à 18 points, « Conventionnel » à 12,
//     donc le test sur-recommandait la recherche et sous-recommandait la gestion ;
//  2. le profil annoncé (deux dimensions de tête) se jouait à un point près dans deux tiers des cas,
//     et il était pourtant présenté comme net.
//
// Ces tests échouent si l'un des deux revient, par exemple en ajoutant une question.
import { describe, expect, it } from "vitest";
import { appliquerFreins, budgetSuffisant, COURT_FREIN, dureeAcceptable, FREINS, LIBELLE_FREIN, serieConseillee } from "@/lib/reco-filtres";

import { AISANCE, CODES_RIASEC, MAX_DIM, NIVEAUX, QUESTIONS, SECONDES_MIN_PAR_QUESTION, ecartsAisance, fiabilite, profilTranche, trancherParAisance } from "@/lib/test";
import { computeResult } from "@/lib/riasec";

/** Points qu'un choix donne à une dimension : 2 au premier code, 1 au second. */
const pts = (codes: string[], c: string) => {
  const i = codes.indexOf(c);
  return i < 0 ? 0 : i === 0 ? 2 : 1;
};
/** Maximum qu'une dimension peut atteindre : le meilleur choix de chaque question. */
const maxAtteignable = (c: string) => QUESTIONS.reduce((a, q) => a + Math.max(...q.choices.map((ch) => pts(ch.codes, c))), 0);

describe("test d'orientation : équilibre du questionnaire", () => {
  it("les six dimensions sont atteignables au même maximum", () => {
    const par = Object.fromEntries(CODES_RIASEC.map((c) => [c, maxAtteignable(c)]));
    expect(par).toEqual(Object.fromEntries(CODES_RIASEC.map((c) => [c, MAX_DIM])));
  });

  it("MAX_DIM décrit bien le questionnaire", () => {
    expect(maxAtteignable("R")).toBe(MAX_DIM);
  });

  it("aucun choix ne porte plus de deux codes, et aucun code en double", () => {
    for (const q of QUESTIONS)
      for (const ch of q.choices) {
        expect(ch.codes.length, `${q.q} — ${ch.t}`).toBeLessThanOrEqual(2);
        expect(new Set(ch.codes).size, `${q.q} — ${ch.t}`).toBe(ch.codes.length);
        for (const c of ch.codes) expect(CODES_RIASEC).toContain(c as (typeof CODES_RIASEC)[number]);
      }
  });

  it("aucune dimension n'est absente de plus de la moitié des questions", () => {
    for (const c of CODES_RIASEC) {
      const presente = QUESTIONS.filter((q) => q.choices.some((ch) => ch.codes.includes(c))).length;
      expect(presente, `dimension ${c}`).toBeGreaterThanOrEqual(Math.ceil(QUESTIONS.length / 2));
    }
  });
});

describe("test d'orientation : un profil serré est annoncé comme tel", () => {
  it("profil net quand la 2e dimension devance nettement la 3e", () => {
    const r = profilTranche({ R: 40, I: 100, A: 30, S: 80, E: 35, C: 25 });
    expect(r.tranche).toBe(true);
    expect([r.premier, r.second]).toEqual(["I", "S"]);
  });

  it("profil non tranché quand la 2e et la 3e se tiennent à un point", () => {
    const r = profilTranche({ R: 40, I: 100, A: 78, S: 80, E: 35, C: 25 });
    expect(r.tranche).toBe(false);
    expect(r.second).toBe("S");
    expect(r.alternative).toBe("A");
  });

  it("égalité parfaite : jamais annoncée comme un profil net", () => {
    expect(profilTranche({ R: 50, I: 100, A: 80, S: 80, E: 50, C: 50 }).tranche).toBe(false);
  });

  it("le seuil vaut un point du questionnaire, pas une valeur arbitraire", () => {
    const pas = 75 / MAX_DIM;
    expect(profilTranche({ R: 10, I: 100, A: 60, S: 60 + pas, E: 10, C: 10 }).tranche).toBe(false);
    expect(profilTranche({ R: 10, I: 100, A: 60, S: 60 + pas * 2, E: 10, C: 10 }).tranche).toBe(true);
  });
});

describe("freins d'une recommandation (série, durée, budget)", () => {
  it("sans information sur l'élève, aucun frein n'est inventé", () => {
    expect(serieConseillee({ MA: ["C"] }, null)).toBe(true);        // série non renseignée
    expect(serieConseillee({}, "A1")).toBe(true);                   // formation sans série conseillée
    expect(dureeAcceptable(5, null)).toBe(true);                    // durée non renseignée
    expect(budgetSuffisant(null, 80000)).toBe(true);                // budget non renseigné
    expect(budgetSuffisant(50000, null)).toBe(true);                // école qui ne publie pas ses tarifs
  });

  it("chaque frein se déclenche sur un fait, pas sur une estimation", () => {
    expect(serieConseillee({ MA: ["C", "D"] }, "A1")).toBe(false);
    expect(serieConseillee({ MA: ["C", "D"] }, "C")).toBe(true);
    expect(dureeAcceptable(5, 3)).toBe(false);
    expect(dureeAcceptable(3, 3)).toBe(true);
    expect(budgetSuffisant(60000, 80000)).toBe(false);
    expect(budgetSuffisant(80000, 80000)).toBe(true);
  });

  it("les freins minorent sans exclure, et le budget pèse plus que la durée", () => {
    expect(appliquerFreins(90, [])).toBe(90);
    expect(appliquerFreins(90, ["duree"])).toBe(81);
    expect(appliquerFreins(90, ["serie"])).toBeLessThan(appliquerFreins(90, ["duree"]));
    expect(appliquerFreins(90, ["budget"])).toBeLessThan(appliquerFreins(90, ["serie"]));
    expect(appliquerFreins(90, ["budget", "serie", "duree"])).toBeGreaterThan(0); // jamais zéro : la piste reste visible
  });

  it("chaque frein a une étiquette courte et une phrase complète", () => {
    for (const f of FREINS) {
      expect(COURT_FREIN[f].length).toBeGreaterThan(5);
      expect(LIBELLE_FREIN[f].length).toBeGreaterThan(COURT_FREIN[f].length);
    }
  });
});

describe("réponses données au hasard : repérées, jamais refusées", () => {
  const N = QUESTIONS.length;
  /** Une passation variée, sans position dominante. */
  const serieuse = () => QUESTIONS.map((_, i) => (i * 3) % 4);
  /** Une durée normale : bien au-dessus du seuil de vraisemblance. */
  const normal = SECONDES_MIN_PAR_QUESTION * N * 10;

  it("des réponses variées prises au calme passent", () => {
    expect(fiabilite(serieuse(), normal).fiable).toBe(true);
  });

  it("un test bouclé plus vite qu'il n'est lisible est signalé", () => {
    const vite = SECONDES_MIN_PAR_QUESTION * N - 1;
    expect(fiabilite(serieuse(), vite).fiable).toBe(false);
    expect(fiabilite(serieuse(), vite).raisons.join()).toMatch(/trop vite/);
    // Juste au-dessus du seuil : rien n'est signalé (on n'accuse pas un élève rapide).
    expect(fiabilite(serieuse(), SECONDES_MIN_PAR_QUESTION * N).fiable).toBe(true);
  });

  it("le seuil se calcule sur les questions répondues, pas sur le questionnaire entier", () => {
    const trois: (number | null)[] = QUESTIONS.map((_, i) => (i < 3 ? 1 : null));
    expect(fiabilite(trois, SECONDES_MIN_PAR_QUESTION * 3 + 1).fiable).toBe(true);
    expect(fiabilite(trois, SECONDES_MIN_PAR_QUESTION * 3 - 1).fiable).toBe(false);
  });

  it("toujours la même position cochée", () => {
    const a = QUESTIONS.map(() => 0);
    expect(fiabilite(a, normal).fiable).toBe(false);
    expect(fiabilite(a, normal).raisons.join()).toMatch(/même position/);
  });

  it("sans durée connue, seules les réponses sont jugées", () => {
    expect(fiabilite(serieuse()).fiable).toBe(true);          // ancienne passation : pas de durée en base
    expect(fiabilite(serieuse(), null).fiable).toBe(true);
    expect(fiabilite(QUESTIONS.map(() => 0)).fiable).toBe(false); // la position monotone, elle, se voit toujours
  });

  it("un test à peine commencé ne déclenche rien", () => {
    expect(fiabilite(QUESTIONS.map(() => null), 1).fiable).toBe(true);
  });

  it("aucune question n'est exclue du calcul : le questionnaire est entièrement noté", () => {
    const a = serieuse();
    const scores = computeResult(a).values;
    const sansLaDerniere = computeResult(a.map((x, i) => (i === N - 1 ? null : x))).values;
    expect(scores).not.toEqual(sansLaDerniere);
  });
});

describe("aisance perçue : un départage, jamais un filtre", () => {
  it("un item par dimension, trois niveaux de 0 à 2", () => {
    expect(AISANCE.map((i) => i.code).sort()).toEqual([...CODES_RIASEC].sort());
    expect(NIVEAUX.map((n) => n.v)).toEqual([0, 1, 2]);
    for (const i of AISANCE) expect(i.t.length).toBeGreaterThan(20); // une phrase concrète, pas un mot
  });

  it("un profil tranché n'est jamais réordonné par l'aisance", () => {
    // S très haut, A second et nettement devant I : le classement est net.
    const scores = { R: 25, I: 40, A: 80, S: 100, E: 30, C: 25 };
    expect(profilTranche(scores).tranche).toBe(true);
    const t = trancherParAisance(scores, { A: 0, I: 2 }); // pourtant l'élève se dit nul en A et bon en I
    expect(t.departage).toBe(false);
    expect(t.second).toBe("A");
  });

  it("un profil non tranché est départagé par l'aisance, et seulement vers le haut", () => {
    const scores = { R: 25, I: 70, A: 70, S: 100, E: 30, C: 25 }; // I et A à égalité
    expect(profilTranche(scores).tranche).toBe(false);
    const base = profilTranche(scores);
    const mieux = trancherParAisance(scores, { [base.second]: 0, [base.alternative]: 2 });
    expect(mieux.departage).toBe(true);
    expect(mieux.second).toBe(base.alternative);
    // Aisance égale, ou plus faible sur l'alternative : rien ne bouge.
    expect(trancherParAisance(scores, { [base.second]: 1, [base.alternative]: 1 }).departage).toBe(false);
    expect(trancherParAisance(scores, { [base.second]: 2, [base.alternative]: 0 }).departage).toBe(false);
  });

  it("sans aisance déclarée, le classement est celui de l'intérêt seul", () => {
    const scores = { R: 25, I: 70, A: 70, S: 100, E: 30, C: 25 };
    for (const a of [null, undefined, {}]) {
      const t = trancherParAisance(scores, a);
      expect(t.departage).toBe(false);
      expect(t.second).toBe(profilTranche(scores).second);
    }
  });

  it("les écarts nommés sont les dimensions de tête où l'élève ne se sent pas prêt", () => {
    const scores = { R: 25, I: 60, A: 80, S: 100, E: 30, C: 25 }; // tête : S, A, I
    expect(ecartsAisance(scores, { S: 2, A: 0, I: 1 })).toEqual(["A", "I"]);
    expect(ecartsAisance(scores, { S: 2, A: 2, I: 2 })).toEqual([]);
    expect(ecartsAisance(scores, null)).toEqual([]);
    // Une dimension basse n'est jamais citée, même déclarée faible : ce n'est pas un écart, c'est cohérent.
    expect(ecartsAisance(scores, { R: 0, E: 0, C: 0, S: 2, A: 2, I: 2 })).toEqual([]);
  });
});
