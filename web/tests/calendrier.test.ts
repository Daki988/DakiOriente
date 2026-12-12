import { describe, expect, it } from "vitest";
import { REGLE_MAROC, etatCalendrier, fenetre } from "@/lib/calendrier";

describe("calendrier des candidatures (calculs)", () => {
  it("par défaut : année universitaire marocaine, du 1er octobre au 31 juillet", () => {
    expect(fenetre(2027)).toEqual({ rentree: 2027, ouverture: "2026-10-01", cloture: "2027-07-31", personnalise: false });
    expect(etatCalendrier(new Date("2026-12-12T10:00:00Z"))).toMatchObject({ rentree: 2027, ouvert: true });
    // Août et septembre : la rentrée suivante n'est pas encore ouverte.
    expect(etatCalendrier(new Date("2027-08-15T10:00:00Z"))).toMatchObject({ rentree: 2028, ouvert: false, ouverture: "2027-10-01" });
    expect(etatCalendrier(new Date("2027-10-01T00:30:00+01:00"))).toMatchObject({ rentree: 2028, ouvert: true });
  });
  it("le jour de clôture est inclus (heure du Maroc)", () => {
    expect(etatCalendrier(new Date("2027-07-31T23:00:00+01:00"))).toMatchObject({ rentree: 2027, ouvert: true });
    expect(etatCalendrier(new Date("2027-08-01T00:10:00+01:00"))).toMatchObject({ rentree: 2028, ouvert: false });
  });
  it("dates propres à l'école pour une rentrée, défaut pour les autres", () => {
    const ecole = { "2027": { ouverture: "2027-01-15", cloture: "2027-05-31" } };
    expect(etatCalendrier(new Date("2026-12-12T10:00:00Z"), REGLE_MAROC, ecole)).toMatchObject({ rentree: 2027, ouvert: false, personnalise: true });
    expect(etatCalendrier(new Date("2027-03-01T10:00:00Z"), REGLE_MAROC, ecole)).toMatchObject({ rentree: 2027, ouvert: true });
    // Clôture de l'école passée : on bascule sur la rentrée suivante (calendrier par défaut).
    expect(etatCalendrier(new Date("2027-06-15T10:00:00Z"), REGLE_MAROC, ecole)).toMatchObject({ rentree: 2028, ouvert: false, personnalise: false });
  });
});
