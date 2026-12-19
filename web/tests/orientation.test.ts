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

import { CODES_RIASEC, MAX_DIM, QUESTIONS, profilTranche } from "@/lib/test";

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
