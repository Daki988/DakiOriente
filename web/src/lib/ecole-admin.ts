"use client";
// École gérée par un administrateur (mode accompagné, ?eid=) : publiée par EcoleProvider, lue par AppShell pour
// afficher le menu de l'école dans la barre latérale.
import { useSyncExternalStore } from "react";

export type EcoleAdmin = { eid: string; sigle: string } | null;
let courante: EcoleAdmin = null;
const abonnes = new Set<() => void>();
export function setEcoleAdmin(e: EcoleAdmin) {
  if (courante?.eid === e?.eid && courante?.sigle === e?.sigle) return;
  courante = e;
  abonnes.forEach((f) => f());
}
export function useEcoleAdmin() {
  return useSyncExternalStore((f) => { abonnes.add(f); return () => { abonnes.delete(f); }; }, () => courante, () => null);
}
