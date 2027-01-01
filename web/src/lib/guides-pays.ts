// Guides « Étudier au Maroc depuis <pays> » (décembre 2026, référencement par pays d'origine, autorisé pendant le gel).
// Une page par pays suivi par la veille des recherches (scripts/veille_recherches.py) : les titres de section
// reprennent mot pour mot les recherches relevées dans les suggestions de Google de ce pays (13/12/2026), et la
// réponse tient dans les deux premières phrases. Tout vient des référentiels (pays_origine, bourses, séries, coûts) :
// aucun prix inventé (le tarif du visa n'est pas publié officiellement, on le dit), jamais de fourchette.
import type { Ressource, Section } from "./ressources";
import { CHIFFRES } from "./catalogue";
import { etablissements, paysDetailById, series } from "./data";
import { paysOrigineById } from "./pays-origine";
import { convertir } from "./devises";

type Pays = {
  id: string;
  slug: string;
  /** « le Gabon », « la Côte d'Ivoire », « les Comores », « Djibouti » */
  le: string;
  /** « depuis le Gabon », « depuis la Côte d'Ivoire », « depuis les Comores » */
  depuis: string;
  /** « du Gabon », « de Côte d'Ivoire », « des Comores » */
  du: string;
  /** Photo créditée de web/public/images/credits.json (une par pays). */
  photo: string;
  /** Gentilé au pluriel, avec majuscule : « Gabonais » */
  gens: string;
  /** Gentilé au singulier, minuscule : « gabonais » */
  gentile: string;
  /** Nom de la monnaie au pluriel pour les montants : « F CFA », « francs comoriens »… */
  monnaie: string;
  dispenseDepuis?: string;
  /** Recherches relevées (titres de section). */
  q: { visa: string; bourse: string; etudier?: string; prix?: string };
  titreRecherche: string;
};

const PAYS: Pays[] = [
  { id: "GA", photo: "pays-gabon", du: "du Gabon", slug: "etudier-au-maroc-gabon", le: "le Gabon", depuis: "depuis le Gabon", gens: "Gabonais", gentile: "gabonais", monnaie: "F CFA", dispenseDepuis: "5 septembre 2013",
    q: { visa: "Visa Maroc pour les Gabonais : faut-il un visa ?", bourse: "Bourse Maroc Gabon : ANBG ou bourse de coopération ?", etudier: "Étudier au Maroc pour les Gabonais : comment faire ?" },
    titreRecherche: "Étudier au Maroc pour les Gabonais : visa, ANBG" },
  { id: "CG", photo: "pays-congo", du: "du Congo", slug: "etudier-au-maroc-congo", le: "le Congo", depuis: "depuis le Congo (Brazzaville)", gens: "Congolais", gentile: "congolais", monnaie: "F CFA",
    q: { visa: "Visa Maroc Congo Brazzaville : visa ou AEVM ?", bourse: "Bourse Maroc Congo Brazzaville : laquelle demander ?", etudier: "Étudiant congolais au Maroc : comment s'inscrire ?" },
    titreRecherche: "Étudiant congolais au Maroc : visa, AEVM, bourse" },
  { id: "CM", photo: "pays-cameroun", du: "du Cameroun", slug: "etudier-au-maroc-cameroun", le: "le Cameroun", depuis: "depuis le Cameroun", gens: "Camerounais", gentile: "camerounais", monnaie: "F CFA",
    q: { visa: "Visa Maroc pour les Camerounais : comment l'obtenir ?", bourse: "Bourse Maroc Cameroun : laquelle demander ?", prix: "Visa Maroc pour Camerounais : quel prix ?" },
    titreRecherche: "Visa Maroc pour Camerounais : étudier au Maroc" },
  { id: "BF", photo: "pays-burkina", du: "du Burkina Faso", slug: "etudier-au-maroc-burkina-faso", le: "le Burkina Faso", depuis: "depuis le Burkina Faso", gens: "Burkinabè", gentile: "burkinabè", monnaie: "F CFA", dispenseDepuis: "28 janvier 2021",
    q: { visa: "Visa Maroc Burkina Faso : faut-il un visa ?", bourse: "Bourse marocaine au Burkina Faso : qui peut la demander ?" },
    titreRecherche: "Étudier au Maroc depuis le Burkina : visa, bourse" },
  { id: "CI", photo: "pays-cote-ivoire", du: "de Côte d'Ivoire", slug: "etudier-au-maroc-cote-d-ivoire", le: "la Côte d'Ivoire", depuis: "depuis la Côte d'Ivoire", gens: "Ivoiriens", gentile: "ivoirien", monnaie: "F CFA",
    q: { visa: "Visa Maroc pour les Ivoiriens : comment l'obtenir ?", bourse: "Bourse d'étude Côte d'Ivoire Maroc : laquelle demander ?", etudier: "Étudiant ivoirien au Maroc : comment s'inscrire ?", prix: "Visa Maroc Côte d'Ivoire : c'est combien ?" },
    titreRecherche: "Visa Maroc Côte d'Ivoire pour étudier : prix" },
  { id: "MR", photo: "pays-mauritanie", du: "de Mauritanie", slug: "etudier-au-maroc-mauritanie", le: "la Mauritanie", depuis: "depuis la Mauritanie", gens: "Mauritaniens", gentile: "mauritanien", monnaie: "ouguiyas",
    q: { visa: "Visa Maroc Mauritanie : comment l'obtenir pour étudier ?", bourse: "Bourse Maroc Mauritanie : laquelle demander ?" },
    titreRecherche: "Visa Maroc Mauritanie : étudier au Maroc" },
  { id: "KM", photo: "pays-comores", du: "des Comores", slug: "etudier-au-maroc-comores", le: "les Comores", depuis: "depuis les Comores", gens: "Comoriens", gentile: "comorien", monnaie: "francs comoriens",
    q: { visa: "Visa Maroc Comores : comment l'obtenir pour étudier ?", bourse: "Bourse Comores Maroc : laquelle demander ?" },
    titreRecherche: "Bourse Comores Maroc : étudier au Maroc" },
  { id: "DJ", photo: "pays-djibouti", du: "de Djibouti", slug: "etudier-au-maroc-djibouti", le: "Djibouti", depuis: "depuis Djibouti", gens: "Djiboutiens", gentile: "djiboutien", monnaie: "francs Djibouti",
    q: { visa: "Visa Maroc Djibouti : comment l'obtenir pour étudier ?", bourse: "Bourse Maroc Djibouti : laquelle demander ?" },
    titreRecherche: "Bourse Maroc Djibouti : étudier au Maroc" },
  { id: "MG", photo: "pays-madagascar", du: "de Madagascar", slug: "etudier-au-maroc-madagascar", le: "Madagascar", depuis: "depuis Madagascar", gens: "Malgaches", gentile: "malgache", monnaie: "ariary",
    q: { visa: "Visa Maroc pour les Malgaches : comment l'obtenir ?", bourse: "Bourse Maroc Madagascar : laquelle demander ?", etudier: "Étudiant malgache au Maroc : comment s'inscrire ?" },
    titreRecherche: "Étudiant malgache au Maroc : visa et bourse" },
];

const MA = paysDetailById.MA;
const n = (x: number) => Math.round(x).toLocaleString("fr-FR").replace(/[  ]/g, " ");
const PUBLIENT = etablissements.filter((e) => e.frais_publies);
const SCO_MIN = PUBLIENT.length ? Math.min(...PUBLIENT.map((e) => e.frais_publies!.min)) : MA.frais_prive.min;
const VIE_MIN = MA.budget.total_mensuel.min;

/** « 40 500 MAD (environ 2 487 000 F CFA) » : conversion avec la marge de prudence de 3 % de lib/devises. */
const enDeux = (mad: number, p: Pays, devise: string) => {
  const v = convertir(mad, devise);
  return v ? `${n(mad)} MAD (environ ${n(v)} ${p.monnaie})` : `${n(mad)} MAD`;
};

const SOURCES_VISA = ["https://www.acces-maroc.ma", "https://www.consulat.ma/fr/liste-des-pays-dont-les-ressortissants-sont-dispenses-du-visa-dentree-au-maroc"];

function guide(p: Pays): Ressource {
  const o = paysOrigineById[p.id];
  const devise = o.devise;
  const sejour = "Pour étudier, demande ensuite la carte de séjour (mention étudiant) au service des étrangers de la Sûreté nationale (DGSN) de ta ville, dans les 90 jours qui suivent l'arrivée, avec ton attestation d'inscription, ton justificatif de logement et tes justificatifs de ressources.";
  const evisa = "Si tu as déjà un visa ou un titre de séjour valide de l'espace Schengen, des États-Unis, du Royaume-Uni, du Canada, de l'Australie, de l'Irlande, du Japon, de la Nouvelle-Zélande ou des Émirats, tu peux demander un e-Visa en ligne sur acces-maroc.ma au lieu de passer par le consulat.";

  // ----- Entrée au Maroc
  let visa: string[];
  if (o.visa === "dispense" && o.aevm) {
    visa = [
      `Pas de visa, mais une autorisation électronique de voyage (AEVM) : les ${p.gens} sont dispensés de visa pour entrer au Maroc, à condition de demander l'AEVM en ligne sur acces-maroc.ma avant le départ. Garde-la sur ton téléphone et imprimée pour l'embarquement et l'arrivée.`,
      sejour,
    ];
  } else if (o.visa === "dispense") {
    visa = [
      `Non : les ${p.gens} sont dispensés de visa pour entrer au Maroc${p.dispenseDepuis ? ` depuis le ${p.dispenseDepuis}` : ""}, pour un séjour de moins de 90 jours. Il suffit d'un passeport valide.`,
      sejour,
    ];
  } else {
    visa = [
      `Avec un visa demandé à l'ambassade ou au consulat du Maroc avant le départ : les ${p.gens} n'en sont pas dispensés. Précise qu'il s'agit d'un séjour d'études et compte plusieurs semaines : lance la demande dès que tu as ton attestation d'inscription ou de préinscription.`,
      ...(o.evisa_conditionnel ? [evisa] : []),
      sejour,
    ];
  }

  const sections: Section[] = [
    {
      titre: p.q.etudier ?? `Étudier au Maroc ${p.depuis} : comment faire ?`,
      texte: [
        `Choisis une formation dans une école reconnue par l'État ou une filière accréditée, puis candidate en ligne avec ton dossier (pièce d'identité, relevés de notes, diplôme du bac ou attestation de réussite). Sur Navigoal, les candidatures pour la rentrée de septembre s'ouvrent le 1er octobre et se ferment le 31 juillet, sauf dates propres à l'école.`,
        `Navigoal présente ${CHIFFRES.etablissements} établissements privés dans ${CHIFFRES.villes} villes du Maroc, avec leur label officiel et la date de fin d'accréditation de chaque filière. Une fois admis, viennent l'entrée au Maroc, le logement et la carte de séjour, détaillés ci-dessous.`,
      ],
      liens: [{ href: "/etablissements/", libelle: "Voir les écoles" }, { href: "/orientation/", libelle: "Faire le test d'orientation" }],
    },
    { titre: p.q.visa, texte: visa, liens: [{ href: "/ressources/visa-carte-de-sejour/", libelle: "Guide visa et carte de séjour" }] },
  ];

  if (p.id === "CI") {
    sections.push(
      { titre: "Le visa Maroc pour les Ivoiriens a-t-il pris fin ?", texte: [
        "Non, pas à notre connaissance : le visa, rétabli le 1er septembre 2024 d'un commun accord pour deux ans, est toujours demandé, et aucune levée officielle n'a été publiée (vérification de décembre 2026). La liste des pays dispensés de consulat.ma cite encore la Côte d'Ivoire, mais elle n'est pas à jour : vérifie sur acces-maroc.ma avant d'acheter ton billet.",
      ] },
      { titre: "Visa Maroc Côte d'Ivoire : documents à fournir", texte: [
        "Les pièces les plus demandées sont le passeport valide, l'attestation d'inscription ou de préinscription de l'école, un justificatif de ressources (prise en charge des parents, relevés bancaires ou bourse) et un justificatif d'hébergement, avec le diplôme du bac et les relevés de notes légalisés. La liste exacte est donnée par l'ambassade du Maroc à Abidjan : vérifie-la avant le rendez-vous.",
      ] },
      { titre: "Visa Maroc Côte d'Ivoire en ligne : est-ce possible ?", texte: [
        `Seulement dans un cas : l'e-Visa en ligne (acces-maroc.ma) est réservé aux Ivoiriens qui ont déjà un visa ou un titre de séjour valide de l'espace Schengen, des États-Unis, du Royaume-Uni, du Canada ou d'un autre pays de la liste officielle. Sinon, la demande se fait auprès de l'ambassade du Maroc.`,
      ] },
// Veille des recherches, relevé du 1er janvier 2027.
      { titre: "Visa Maroc pour un Ivoirien vivant en France", texte: [
        "Avec un titre de séjour français ou un visa Schengen en cours de validité, un Ivoirien peut demander un e-Visa en ligne sur acces-maroc.ma, sans passer par le consulat. Sans titre de séjour valide, la demande se fait auprès du consulat du Maroc.",
        "L'e-Visa sert à entrer au Maroc : avant de le demander pour un séjour d'études, fais confirmer par le consulat qu'il convient. Il faut ensuite demander la carte de séjour étudiant dans les 90 jours qui suivent l'arrivée.",
      ] },
    );
  }
  if (p.q.prix) {
    sections.push({ titre: p.q.prix, texte: [
      `Le tarif du visa est fixé par l'ambassade ou le consulat du Maroc et peut changer : il n'est pas publié officiellement en ligne, donc Navigoal ne l'affiche pas. Demande-le à la prise de rendez-vous, et prévois aussi les frais de légalisation, de traduction et de photos.`,
    ] });
  }
  if (p.id === "CI") {
    sections.push({ titre: "Carte de séjour au Maroc pour les Ivoiriens", texte: [
      "Elle se demande au service des étrangers de la Sûreté nationale (DGSN) de ta ville, dans les 90 jours qui suivent ton arrivée, avec l'attestation d'inscription, le justificatif de logement et les justificatifs de ressources. Elle est à renouveler chaque année avec la nouvelle attestation d'inscription.",
    ] });
  }

  // ----- Bourses
  if (p.id === "GA") {
    sections.push({ titre: p.q.bourse, liste: [
      "Bourse d'études de l'État gabonais (ANBG) : demandée sur la plateforme eBourse (anbg.online) après les résultats du bac. Conditions : nationalité gabonaise, au moins 10/20 de moyenne en terminale, 22 ans au plus pour un bac général ou technique (27 ans pour un bac professionnel). Pour une école privée au Maroc, vérifie auprès de l'ANBG que l'école et la filière sont acceptées avant de t'engager.",
      "Bourse de coopération (ANBG avec le Maroc) et bourse AMCI : réservées aux universités et établissements publics marocains, pas aux écoles privées présentées sur Navigoal.",
      "Bourses et réductions des écoles privées (mérite, situation sociale) : rassemblées sur la page Bourses de Navigoal.",
    ], liens: [{ href: "/bourses/ga-anbg/", libelle: "Bourse ANBG : conditions et demande" }, { href: "/bourses/", libelle: "Toutes les bourses" }] });
    // Veille des recherches, relevé du 1er janvier 2027 (« anbg gabon fiche de demande de bourse », « anbg en ligne », « suppression de bourse anbg »).
    sections.push({ titre: "ANBG Gabon : fiche de demande de bourse en ligne", texte: [
      "La demande de bourse se remplit en ligne sur la plateforme eBourse (anbg.online) : crée ton compte, choisis ta catégorie, complète le dossier, ajoute tes pièces (PDF ou JPG, 2 Mo au plus), valide avant la date limite et imprime le récépissé. La campagne ouvre chaque année après les résultats du bac, aux dates publiées par l'ANBG.",
      "Pièces à préparer : photo d'identité sur fond blanc, acte de naissance légalisé, certificat de nationalité, relevé de notes du bac et attestation de réussite, attestation d'inscription dans l'établissement d'accueil. Une fois boursier, transmets à temps tes résultats semestriels et ton certificat de scolarité : sans eux, la bourse peut être suspendue.",
    ], liens: [{ href: "https://anbg.online/", libelle: "Plateforme eBourse" }] });
  } else {
    sections.push({ titre: p.q.bourse, liste: [
      "Bourse du Royaume du Maroc (AMCI) : elle passe par la voie diplomatique, dans le quota de places accordé à ton pays par la coopération marocaine. Le dossier est présenté par l'organisme des bourses de ton pays, et elle ne vaut que pour les universités et établissements publics marocains, pas pour les écoles privées.",
      "Bourse nationale : renseigne-toi auprès du ministère de l'Enseignement supérieur de ton pays sur les bourses d'études à l'étranger, et vérifie avant de t'engager qu'elle couvre une école privée au Maroc.",
      "Bourses et réductions des écoles privées (mérite, situation sociale, réduction pour les étudiants africains) : rassemblées sur la page Bourses de Navigoal.",
    ], liens: [{ href: "/bourses/", libelle: "Bourses des écoles et bourses publiques" }] });
  }

  // ----- Coût, dans la monnaie du pays
  sections.push({
    titre: `Combien coûtent les études au Maroc en ${p.monnaie} ?`,
    texte: [
      `Dans une école privée, la scolarité commence à ${enDeux(SCO_MIN, p, devise)} par an parmi les ${PUBLIENT.length} écoles qui publient leurs tarifs ; le montant de chaque école est sur sa fiche quand il est publié. La vie quotidienne (logement, repas, transport) commence à ${enDeux(VIE_MIN, p, devise)} par mois selon la ville.`,
      "Les conversions incluent une marge de prudence de 3 % pour les variations du taux de change. Le devis de Navigoal calcule le coût complet de la formation choisie, ville et logement compris, sur toute la durée des études.",
    ],
    liens: [{ href: "/devis/", libelle: "Calculer le coût complet" }, { href: "/ressources/budget-etudiant/", libelle: "Préparer son budget" }],
  });

  // ----- Bac et séries
  const ss = series.filter((s) => s.pays === p.id);
  const gen = ss.filter((s) => s.filiere === "générale").map((s) => s.code);
  const bac = p.id === "CM"
    ? "Le baccalauréat de l'enseignement francophone et le GCE Advanced Level de l'enseignement anglophone donnent accès aux études supérieures."
    : `Le baccalauréat ${p.du} donne accès aux études supérieures au Maroc.`;
  sections.push({
    titre: `Quel bac ${p.du} pour étudier au Maroc ?`,
    texte: [
      `${bac} Chaque école fixe ensuite les séries admises dans chaque formation : la fiche formation de Navigoal indique les séries conseillées.`,
      gen.length
        ? `Navigoal connaît les ${ss.length} séries du bac ${p.id === "CM" ? "camerounais" : p.id === "CI" ? "ivoirien" : "gabonais"} (générales : ${gen.join(", ")} ; techniques${p.id === "GA" ? " et professionnelles" : ""}) et propose, pour chacune, les domaines et formations qui lui correspondent. La plupart des formations sont enseignées en français${p.id === "CM" ? " : un bachelier anglophone doit s'assurer de son niveau de français" : ""}.`
        : `La plupart des formations sont enseignées en français${p.id === "MR" ? ", ce qui convient aux bacheliers de l'enseignement bilingue arabe et français" : ""}. Prépare ton bac et tes relevés de notes légalisés : ils sont demandés à la candidature et à l'inscription.`,
    ],
    liens: [{ href: "/formations/", libelle: "Voir les formations" }],
  });

  sections.push({
    titre: "Les étapes, de la candidature à l'arrivée",
    liste: [
      "Choisis 1 à 10 formations dans ta liste de vœux et prépare un dossier unique pour toutes les écoles.",
      "Envoie ta liste avant la clôture des candidatures (31 juillet, sauf dates propres à l'école).",
      "Une fois admis, choisis ton école et règle l'inscription directement auprès d'elle.",
      o.visa === "dispense" ? (o.aevm ? "Demande l'AEVM en ligne avant d'acheter ton billet." : "Vérifie la validité de ton passeport (au moins la durée de la carte de séjour).") : "Demande ton visa d'études dès que tu as ton attestation d'inscription.",
      "Réserve ton logement, puis demande la carte de séjour dans les 90 jours suivant l'arrivée.",
    ],
    liens: [{ href: "/ressources/checklist-candidature/", libelle: "Checklist de candidature" }, { href: "/navilease/", libelle: "Trouver un logement" }],
  });

  const sources = [...SOURCES_VISA, "https://www.amci.ma/cooperation-academique"];
  if (p.id === "GA") sources.push("https://anbg.online/", "https://www.anbg-ga.com/bourse-de-cooperation/");
  if (p.id === "CI") sources.push("https://www.infomigrants.net/fr/post/59184/cote-divoire--reintroduction-du-visa-pour-se-rendre-au-maroc-afin-denrayer-limmigration-illegale", "https://www.visamundi.co/en/blog/ivorian-travelers-still-need-visa-for-morocco-despite-two-year-deadline/");

  const regime = o.visa === "dispense" ? (o.aevm ? "sans visa mais avec AEVM" : "sans visa") : "visa obligatoire";
  return {
    slug: p.slug,
    titre: `Étudier au Maroc ${p.depuis} : visa, bourses et coût`,
    titreRecherche: p.titreRecherche,
    resume: `Pour les étudiants ${p.gens.toLowerCase()} : entrée au Maroc (${regime}), carte de séjour, bourses, coût des études en ${p.monnaie} et bac demandé.`,
    type: "guide", theme: "depuis", format: "page", publics: ["lyceen", "etudiant", "parent"],
    href: `/ressources/${p.slug}/`, photo: p.photo, icone: "plane", couleur: "#1a47f5", lecture: 4,
    sections, sources,
  };
}

export const GUIDES_PAYS: Ressource[] = PAYS.map(guide);
