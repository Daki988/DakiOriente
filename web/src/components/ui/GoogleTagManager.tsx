"use client";
import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { BALISES_GOOGLE } from "@/lib/consentement";

// Espaces connectés, back-office et authentification : jamais de Google Tag Manager (adresses et données personnelles).
const PRIVE = /^\/(admin|espace|etablissement|bailleur|parent|conseiller|compte|messages|notifications|appel|paiement|connexion|inscription|mot-de-passe-oublie|premiere-connexion|verification|navilease\/(espace|logements\/nouveau|reservations))(\/|$)/;

/** Délai maximal après le chargement de la page si le visiteur ne fait aucun geste. */
export const DELAI_BALISES_MS = 4000;
const GESTES = ["scroll", "pointerdown", "keydown", "touchstart"] as const;

let chargees = false;
function charger() {
  if (chargees) return;
  chargees = true;
  for (const id of BALISES_GOOGLE) {
    const s = document.createElement("script");
    s.async = true;
    s.src = `https://www.googletagmanager.com/gtm.js?id=${id}`;
    document.head.appendChild(s);
  }
}

/**
 * Balises Google (Tag Manager et balise Google) chargées APRÈS l'affichage : au premier geste du visiteur ou
 * DELAI_BALISES_MS après l'événement « load ». Mesure du 14/12/2026 (Lighthouse, mobile) : elles pesaient 379 Ko sur
 * 625 Ko de JavaScript et, chargées dès le <head>, prenaient la bande passante de la page sur les réseaux lents.
 * Le consentement refusé par défaut et l'événement de démarrage de GTM restent posés tôt (SCRIPT_CONSENTEMENT) :
 * rien ne change dans ce qui est mesuré, seulement le moment.
 */
export function GoogleTagManager() {
  const path = usePathname();
  const prive = PRIVE.test(path);
  useEffect(() => {
    if (prive || chargees) return;
    let minuteur: ReturnType<typeof setTimeout> | undefined;
    const declencher = () => { nettoyer(); charger(); };
    const nettoyer = () => {
      if (minuteur) clearTimeout(minuteur);
      window.removeEventListener("load", apresChargement);
      for (const g of GESTES) window.removeEventListener(g, declencher);
    };
    function apresChargement() { minuteur = setTimeout(declencher, DELAI_BALISES_MS); }
    for (const g of GESTES) window.addEventListener(g, declencher, { once: true, passive: true });
    if (document.readyState === "complete") apresChargement();
    else window.addEventListener("load", apresChargement, { once: true });
    return nettoyer;
  }, [prive]);
  return null;
}
