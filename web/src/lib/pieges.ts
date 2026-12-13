// Pièges anti-copie (13/12/2026). On ne peut pas empêcher une copie du site ou de son référentiel, mais on peut
// le savoir le jour même. Trois pièges, tous publics par construction (ce fichier part dans le navigateur) :
//
// 1. PHRASE_SIGNATURE : phrase introuvable ailleurs sur le web (vérifiée le 13/12/2026), au pied de chaque page.
//    À chercher une fois par mois, entre guillemets, sur Google et Bing : tout autre site qui la porte a copié nos pages.
// 2. CLE_API_LEURRE : fausse clé d'API exposée dans window.__NAVIGOAL__ (components/ui/Audience.tsx). Elle ne sert à
//    rien et n'est jamais envoyée par le site : quiconque l'utilise contre /api l'a prise dans notre code.
// 3. EXPORT_LEURRE : fausse adresse d'export du catalogue, citée à côté de la clé, jamais appelée par le site.
//
// Détection et alerte e-mail de l'équipe (événement « intrusion ») : server/services/pieges.ts, appelé par dispatch().
// Ne jamais changer ces valeurs sans raison : une copie ancienne doit rester reconnaissable.

export const PHRASE_SIGNATURE = "Chaque bachelier trace sa route, du baobab au minaret.";
export const CLE_API_LEURRE = "nvg_live_jvRBIep3hbOjfIb0RQr1DAcePlHvJvwt";
export const EXPORT_LEURRE = "/api/v1/export/catalogue";

/** Configuration « publique » exposée dans la page : un appât, rien ici n'est utilisé par le site. */
export const CONFIG_PUBLIQUE = { api: "/api", version: "v1", cle: CLE_API_LEURRE, export: EXPORT_LEURRE } as const;
