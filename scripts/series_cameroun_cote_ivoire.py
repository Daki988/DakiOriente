#!/usr/bin/env python3
"""Séries du baccalauréat du Cameroun et de la Côte d'Ivoire, et vérification du Sénégal (décembre 2026).

Même méthode que `series_techniques_gabon.py` : chaque série reprend les domaines, le profil RIASEC, les formations
accessibles et les métiers d'une ou plusieurs séries proches déjà au référentiel (ex. CM C ≈ GA C, CM FIG ≈ GA GSI,
CI G2 ≈ GA G2), puis est ajoutée aux `series_recommandees` des formations (clé du pays) où l'une de ses séries
proches figure. Les séries artistiques reçoivent une liste de formations propre. Ajoute aussi CM et CI au
référentiel `pays.json` (validation des codes pays) et à `_meta.orientation_fin_college`. Script idempotent.

Sources consultées (11/12/2026) — aucune liste officielle complète n'est en ligne chez l'OBC, la DECO ou l'Office du bac :
- Cameroun, bac général : Cameroon Tribune, « Baccalauréat général : plus de 144 000 candidats en lice » (session 2025,
  séries A, ABI, C, D, E, TI) https://cameroon-tribune.cm/article.html/70563/fr.html/details_2 ; CRTV, « Baccalaureate
  2026: Candidates Begin Written Phase Nationwide » (séries A, ABI, C, D, E, SH, TI ; « A4 Espagnol, A4 Chinois »)
  https://crtv.cm/news/non-classe/baccalaureate-2026-candidates-begin-written-phase-nationwide ; Cameroon Tribune,
  « Baccalauréat A, ABI, C, D, E et TI : rendez-vous lundi » (ABI = littéraires bilingues)
  https://www.cameroon-tribune.cm/article.html/48428/en.html/baccalaureat-a-abi-c-d-e-ti-rendez-vous-lundi
- Cameroun, bac technique : Cameroon Tribune, « Baccalauréat industriel et commercial : épreuves écrites dès
  aujourd'hui » (AF1-AF3, F1-F8, ACA, CG, ACC, FIG, SES) https://cameroon-tribune.cm/article.html/76929/fr.html/details_2 ;
  calendrier OBC repris par Kamerpower https://kamerpower.com/fr/calendrier-des-examens-2014-office-du-baccalaureat-du-cameroun/
- Cameroun, sous-système anglophone : GCE Board https://www.camgceb.org (A Level par matières, pas de séries)
- Côte d'Ivoire : calendrier des épreuves écrites du bac 2026 par série (A1, A2, B, C, D, E, F1, F2, F3, F4, F7, G1,
  G2, H1, H2, H3) https://www.yessouan.ci/BAC-2026-Cote-d-Ivoire-voici-le-calendrier-officiel-des-epreuves-ecrites-par-serie-du-15-au-19-juin_a8632.html ;
  Service public de Côte d'Ivoire (inscription DECO, men-deco.org) https://servicepublic.gouv.ci/accueil/detaildemarcheparticulier/2/391/142
- Sénégal : Le Soleil, « Baccalauréat technique 2025 : 3 446 candidats » (T1, T2, F6, STIDD, STEG)
  https://lesoleil.sn/actualites/education/baccalaureat-technique-2025-3-446-candidats-planchent-a-partir-daujourdhui/ ;
  Sencampus, « Les séries du bac sénégalais » https://www.sencampus.com/dossiers/apres-le-bac-au-senegal/series-bac-senegal-que-choisir ;
  AllAfrica, « Réforme du baccalauréat : dans le secret des délibérations de la commission technique » (février 2026)
  https://fr.allafrica.com/stories/202602060374.html
"""
import json
from pathlib import Path

REF = Path(__file__).resolve().parent.parent / "data" / "referentiels"
SRC_CM = "Office du baccalauréat du Cameroun, séries des sessions 2025 et 2026 d'après Cameroon Tribune et la CRTV (relevé du 11/12/2026)"
SRC_GCE = "Cameroon GCE Board (camgceb.org), GCE Advanced Level par matières (relevé du 11/12/2026)"
SRC_CI = "Direction des examens et concours (DECO), séries du calendrier des épreuves écrites du bac 2026 (relevé du 11/12/2026)"
SRC_SN = "Office du bac du Sénégal, séries de la session 2025 d'après Le Soleil (relevé du 11/12/2026)"

ART_FORMATIONS = ["frm-licence-beaux-arts", "frm-licence-design-graphique", "frm-licence-patrimoine", "frm-licence-audiovisuel-cinema",
                  "frm-licence-communication", "frm-architecture"]
ART = {"domaines_ouverts": ["dom-arts-design", "dom-communication", "dom-education"], "riasec": ["A", "R"], "formations_accessibles": ART_FORMATIONS}

GCE = ("Le GCE Advanced Level n'a pas de séries : chaque candidat passe plusieurs matières (souvent 3 à 5). Choisis le groupe "
       "qui correspond à la plupart de tes matières. Les écoles demandent en général au moins deux matières réussies au niveau A : "
       "à vérifier auprès de chaque école.")

# (id, code, intitulé, filière, séries proches, matières dominantes, remarque, source, surcharges)
CM = [
    ("cm-bac-a", "A", "Lettres et philosophie", "générale", ["ga-bac-a1", "ga-bac-a2"],
     ["Philosophie", "Français", "Langues vivantes", "Histoire-géographie"],
     "L'Office du bac distingue des sous-séries (ex. A4 Allemand, A4 Espagnol, A4 Chinois, selon la seconde langue vivante) : "
     "choisis A quelle que soit ta sous-série. Liste exacte des sous-séries à confirmer.", SRC_CM, {}),
    ("cm-bac-abi", "ABI", "Lettres bilingue (français-anglais)", "générale", ["ga-bac-a2"],
     ["Philosophie", "Français", "Anglais", "Littérature"],
     "Littéraires bilingues : enseignements en français et en anglais, plus une autre langue vivante.", SRC_CM, {}),
    ("cm-bac-sh", "SH", "Sciences humaines", "générale", ["sn-bac-l2", "ga-bac-a1"],
     ["Philosophie", "Histoire-géographie", "Français", "Langues vivantes"],
     "Série citée par la CRTV parmi les séries du bac général de la session 2026 ; intitulé exact et contenu à confirmer auprès de l'Office du bac.",
     SRC_CM, {}),
    ("cm-bac-c", "C", "Mathématiques et sciences physiques", "générale", ["ga-bac-c"],
     ["Mathématiques", "Sciences physiques", "Chimie", "SVT"], None, SRC_CM, {}),
    ("cm-bac-d", "D", "Mathématiques et sciences de la vie et de la Terre", "générale", ["ga-bac-d"],
     ["SVT", "Mathématiques", "Sciences physiques", "Chimie"], None, SRC_CM, {}),
    ("cm-bac-e", "E", "Mathématiques et technologie", "générale", ["ga-bac-e"],
     ["Mathématiques", "Sciences physiques", "Technologie", "Dessin technique"],
     "Série du bac de l'enseignement général, avec épreuves pratiques de technologie.", SRC_CM, {}),
    ("cm-bac-ti", "TI", "Technologies de l'information (informatique)", "générale", ["ga-bac-e", "ga-bac-gsi"],
     ["Informatique", "Mathématiques", "Sciences physiques", "Algorithmique"],
     "Série scientifique du bac général (rapport de stage à l'examen). Intitulé officiel à confirmer auprès de l'Office du bac.", SRC_CM, {}),
    # Enseignement technique industriel
    ("cm-bac-f1", "F1", "Fabrication mécanique", "technique", ["ga-bac-f1"],
     ["Construction mécanique", "Fabrication", "Dessin technique", "Mathématiques"], None, SRC_CM, {}),
    ("cm-bac-f2", "F2", "Électronique", "technique", ["ga-bac-f2"],
     ["Électronique", "Physique appliquée", "Mathématiques", "Informatique industrielle"], None, SRC_CM, {}),
    ("cm-bac-f3", "F3", "Électrotechnique", "technique", ["ga-bac-f3"],
     ["Électrotechnique", "Physique appliquée", "Mathématiques", "Schémas électriques"], None, SRC_CM, {}),
    ("cm-bac-f4", "F4", "Génie civil", "technique", ["ga-bac-f4"],
     ["Construction", "Résistance des matériaux", "Dessin de bâtiment", "Mathématiques"],
     "Trois options : bâtiment (F4/BA), bureau d'études (F4/BE) et travaux publics (F4/TP).", SRC_CM, {}),
    ("cm-bac-f5", "F5", "Froid et climatisation", "technique", ["ga-bac-f3", "ga-bac-ere"],
     ["Froid et climatisation", "Thermodynamique", "Électrotechnique", "Mathématiques"],
     "Intitulé donné par Cameroon Tribune en 2026 ; d'autres sources plus anciennes en donnent un différent : à confirmer.", SRC_CM,
     {"extra_formations": ["frm-ts-froid-climatisation"]}),
    ("cm-bac-f6", "F6", "Génie chimique", "technique", ["sn-bac-f6", "ga-bac-clpi"],
     ["Chimie", "Génie des procédés", "Sciences physiques", "Mathématiques"], None, SRC_CM, {}),
    ("cm-bac-f7", "F7", "Sciences et technologies biologiques et médico-sanitaires", "technique", ["ga-bac-bgb"],
     ["Biologie", "Biochimie", "Microbiologie", "Chimie"], None, SRC_CM, {}),
    ("cm-bac-f8", "F8", "Sciences et technologies de la santé et du social", "technique", ["ga-bac-bgb"],
     ["Sciences sanitaires et sociales", "Biologie humaine", "Économie sociale", "Communication"], None, SRC_CM,
     {"riasec": ["S", "I"], "extra_formations": ["frm-licence-travail-social"]}),
    ("cm-bac-af1", "AF1", "Artistique, option céramique", "technique", [],
     ["Arts plastiques", "Céramique", "Dessin", "Histoire de l'art"], None, SRC_CM, ART),
    ("cm-bac-af2", "AF2", "Artistique, option peinture", "technique", [],
     ["Arts plastiques", "Peinture", "Dessin", "Histoire de l'art"], None, SRC_CM, ART),
    ("cm-bac-af3", "AF3", "Artistique, option sculpture", "technique", [],
     ["Arts plastiques", "Sculpture", "Dessin", "Histoire de l'art"], None, SRC_CM, ART),
    # Enseignement technique tertiaire (bac STT)
    ("cm-bac-aca", "ACA", "Action et communication administratives", "technique", ["ga-bac-aca"],
     ["Communication administrative", "Bureautique", "Économie et droit", "Français"], None, SRC_CM, {}),
    ("cm-bac-acc", "ACC", "Action et communication commerciales", "technique", ["ga-bac-acc"],
     ["Techniques commerciales", "Communication", "Économie et droit", "Langues vivantes"], None, SRC_CM, {}),
    ("cm-bac-cg", "CG", "Comptabilité et gestion", "technique", ["ga-bac-cg"],
     ["Comptabilité", "Gestion", "Mathématiques", "Économie et droit"], None, SRC_CM, {}),
    ("cm-bac-fig", "FIG", "Fiscalité et informatique de gestion", "technique", ["ga-bac-gsi", "ga-bac-cfe"],
     ["Fiscalité", "Informatique de gestion", "Comptabilité", "Mathématiques"], None, SRC_CM, {}),
    ("cm-bac-ses", "SES", "Sciences économiques et sociales", "technique", ["ga-bac-b"],
     ["Économie", "Sociologie", "Mathématiques", "Histoire-géographie"],
     "Série du bac STT (enseignement technique tertiaire), à ne pas confondre avec une série du bac général.", SRC_CM, {}),
    # Sous-système anglophone : GCE A Level (groupes de matières)
    ("cm-bac-gce-sciences", "GCE A Level Sciences", "GCE Advanced Level, matières scientifiques (mathématiques, physique, chimie, biologie, informatique…)",
     "générale", ["ga-bac-c", "ga-bac-d"], ["Mathematics", "Physics", "Chemistry", "Biology"], GCE, SRC_GCE, {}),
    ("cm-bac-gce-arts", "GCE A Level Arts", "GCE Advanced Level, matières littéraires (littérature anglaise, histoire, géographie, français, philosophie…)",
     "générale", ["ga-bac-a1", "ga-bac-a2"], ["Literature in English", "History", "Geography", "French"], GCE, SRC_GCE, {}),
    ("cm-bac-gce-commercial", "GCE A Level Commercial", "GCE Advanced Level, matières économiques et commerciales (économie, comptabilité, gestion…)",
     "générale", ["ga-bac-b", "ga-bac-cg"], ["Economics", "Accounting", "Business Management", "Mathematics"], GCE, SRC_GCE, {}),
    ("cm-bac-gce-technical", "GCE A Level Technical", "GCE Advanced Level de l'enseignement technique (électricité, mécanique, bâtiment, informatique…)",
     "technique", ["ga-bac-f1", "ga-bac-f2", "ga-bac-f3", "ga-bac-f4"], ["Technical drawing", "Mathematics", "Physics", "Workshop technology"],
     GCE + " Liste des spécialités du GCE technique à confirmer auprès du GCE Board.", SRC_GCE, {}),
]

CI = [
    ("ci-bac-a1", "A1", "Lettres et philosophie, avec mathématiques", "générale", ["ga-bac-a1"],
     ["Philosophie", "Français", "Mathématiques", "Histoire-géographie"], "Intitulé à confirmer auprès de la DECO.", SRC_CI, {}),
    ("ci-bac-a2", "A2", "Lettres et langues vivantes", "générale", ["ga-bac-a2"],
     ["Philosophie", "Français", "Langues vivantes (LV1, LV2)", "Histoire-géographie"], None, SRC_CI, {}),
    ("ci-bac-c", "C", "Mathématiques et sciences physiques", "générale", ["ga-bac-c"],
     ["Mathématiques", "Physique-chimie", "SVT"], None, SRC_CI, {}),
    ("ci-bac-d", "D", "Mathématiques et sciences de la vie et de la Terre", "générale", ["ga-bac-d"],
     ["SVT", "Mathématiques", "Physique-chimie"], None, SRC_CI, {}),
    ("ci-bac-b", "B", "Économie", "technique", ["ga-bac-b"],
     ["Économie", "Mathématiques", "Physique-chimie", "Histoire-géographie"],
     "Série toujours au calendrier du bac 2026 ; intitulé exact et rattachement (général ou technique) à confirmer auprès de la DECO.", SRC_CI, {}),
    ("ci-bac-e", "E", "Mathématiques et techniques", "technique", ["ga-bac-e"],
     ["Mathématiques", "Physique-chimie", "Étude de fabrication", "Technologie"], None, SRC_CI, {}),
    ("ci-bac-f1", "F1", "Construction mécanique", "technique", ["ga-bac-f1"],
     ["Construction mécanique", "Étude ou projet", "Mathématiques", "Physique appliquée"], "Intitulé à confirmer (construction ou fabrication mécanique).", SRC_CI, {}),
    ("ci-bac-f2", "F2", "Électronique", "technique", ["ga-bac-f2"],
     ["Électronique", "Physique appliquée", "Mathématiques"], None, SRC_CI, {}),
    ("ci-bac-f3", "F3", "Électrotechnique", "technique", ["ga-bac-f3"],
     ["Électrotechnique", "Physique appliquée", "Mathématiques"], None, SRC_CI, {}),
    ("ci-bac-f4", "F4", "Génie civil", "technique", ["ga-bac-f4"],
     ["Génie civil", "Résistance des matériaux", "Physique appliquée", "Mathématiques"], None, SRC_CI, {}),
    ("ci-bac-f7", "F7", "Biochimie et biologie", "technique", ["ga-bac-bgb"],
     ["Biochimie", "Technologie de laboratoire", "Biologie", "Chimie"], "Intitulé à confirmer auprès de la DECO.", SRC_CI, {}),
    ("ci-bac-g1", "G1", "Techniques administratives", "technique", ["ga-bac-g1", "ga-bac-aca"],
     ["Techniques administratives", "Bureautique", "Législation", "Économie"], "Intitulé à confirmer auprès de la DECO.", SRC_CI, {}),
    ("ci-bac-g2", "G2", "Techniques quantitatives de gestion", "technique", ["ga-bac-g2", "ga-bac-cg"],
     ["Comptabilité", "Mathématiques", "Économie", "Droit"], "Intitulé à confirmer auprès de la DECO.", SRC_CI, {}),
]
for code, lib in (("H1", "Arts, série artistique H1"), ("H2", "Arts, série artistique H2"), ("H3", "Arts, série artistique H3")):
    CI.append((f"ci-bac-{code.lower()}", code, lib, "générale", [], ["Arts", "Langue vivante", "Français", "Philosophie"],
               "Série de l'enseignement artistique (épreuves de solfège, musicologie ou littérature dramatique selon la série) ; "
               "spécialité exacte de chaque série (arts plastiques, musique, arts dramatiques) à confirmer auprès de la DECO.", SRC_CI, ART))

SN = [
    ("sn-bac-t1", "T1", "Fabrication mécanique (ancienne série)", "technique", ["sn-bac-stidd"],
     ["Construction mécanique", "Fabrication", "Mathématiques", "Sciences physiques"],
     "Ancienne série remplacée par STIDD, encore présente aux sessions 2025 et 2026 du bac technique : garde-la si c'est celle de ton diplôme.", SRC_SN, {}),
    ("sn-bac-t2", "T2", "Électrotechnique (ancienne série)", "technique", ["sn-bac-stidd"],
     ["Électrotechnique", "Physique appliquée", "Mathématiques", "Sciences physiques"],
     "Ancienne série remplacée par STIDD, encore présente aux sessions 2025 et 2026 du bac technique : garde-la si c'est celle de ton diplôme.", SRC_SN, {}),
]

META = {
    "CM": {"examen": "BEPC (sous-système francophone) ou GCE Ordinary Level (sous-système anglophone)", "voies": [
        "2nde A (→ A, ABI, SH)", "2nde C (→ C, D, E, TI)",
        "Enseignement technique industriel (→ F1, F2, F3, F4, F5, F6, F7, F8, AF1-AF3)",
        "Enseignement technique tertiaire, bac STT (→ ACA, ACC, CG, FIG, SES)",
        "Sous-système anglophone : Lower Sixth puis GCE Advanced Level (matières au choix, sans séries)",
        "Formation professionnelle (CAP, brevet de technicien, brevet professionnel)"]},
    "CI": {"examen": "BEPC", "voies": [
        "2nde A (→ A1, A2)", "2nde C (→ C, D)",
        "Lycée technique (→ B, E, F1, F2, F3, F4, F7, G1, G2)",
        "Lycée d'enseignement artistique (→ H1, H2, H3)",
        "Formation professionnelle (CAP, BEP, BT)"]},
}

PAYS = [
    {"id": "CM", "nom": "Cameroun", "capitale": "Yaoundé", "langue_enseignement": ["fr", "en"], "monnaie": "XAF", "indicatif": "+237",
     "examens": {"fin_primaire": "CEP / First School Leaving Certificate", "fin_college": "BEPC / GCE Ordinary Level",
                 "fin_lycee": "Baccalauréat / GCE Advanced Level"},
     "systeme_superieur": "LMD (Licence-Master-Doctorat) + BTS/HND",
     "organismes": [{"sigle": "MINESEC", "nom": "Ministère des Enseignements secondaires"},
                    {"sigle": "MINESUP", "nom": "Ministère de l'Enseignement supérieur"},
                    {"sigle": "OBC", "nom": "Office du baccalauréat du Cameroun"},
                    {"sigle": "GCE Board", "nom": "Cameroon General Certificate of Education Board"}],
     "paiement_mobile": ["MTN Mobile Money", "Orange Money"],
     "villes_universitaires": ["Yaoundé", "Douala", "Dschang", "Buea", "Ngaoundéré", "Maroua", "Bamenda", "Bertoua", "Ebolowa", "Garoua"]},
    {"id": "CI", "nom": "Côte d'Ivoire", "capitale": "Yamoussoukro", "langue_enseignement": ["fr"], "monnaie": "XOF", "indicatif": "+225",
     "examens": {"fin_primaire": "CEPE", "fin_college": "BEPC", "fin_lycee": "Baccalauréat"},
     "systeme_superieur": "LMD (Licence-Master-Doctorat) + BTS",
     "organismes": [{"sigle": "MENA", "nom": "Ministère de l'Éducation nationale et de l'Alphabétisation"},
                    {"sigle": "MESRS", "nom": "Ministère de l'Enseignement supérieur et de la Recherche scientifique"},
                    {"sigle": "DECO", "nom": "Direction des examens et concours", "site_web": "https://www.men-deco.org"}],
     "paiement_mobile": ["Orange Money", "MTN Mobile Money", "Moov Money", "Wave"],
     "villes_universitaires": ["Abidjan", "Bouaké", "Yamoussoukro", "Daloa", "Korhogo", "San-Pédro", "Man"]},
]


def uniq(xs):
    vus, out = set(), []
    for x in xs:
        if x not in vus:
            vus.add(x); out.append(x)
    return out


def main():
    sp, fp, pp = REF / "series.json", REF / "formations.json", REF / "pays.json"
    S, Fo, P = (json.loads(p.read_text()) for p in (sp, fp, pp))
    par_id = {s["id"]: s for s in S["items"]}
    fid = {f["id"]: f for f in Fo["items"]}
    met_valides = {m["id"] for m in json.loads((REF / "metiers.json").read_text())["items"]}

    regles = {}
    for sid, code, intitule, filiere, proches, matieres, remarque, source, sur in CM + CI + SN:
        pays = sid[:2].upper()
        refs = [par_id[p] for p in proches]
        if "formations_accessibles" in sur:
            fa = list(sur["formations_accessibles"])
        else:
            fa = uniq([f for r in refs for f in r["formations_accessibles"]] + sur.get("extra_formations", []))
        domaines = sur.get("domaines_ouverts") or uniq([d for r in refs for d in r["domaines_ouverts"]])
        riasec = sur.get("riasec") or refs[0]["riasec"]
        if refs:
            metiers = uniq([m for r in refs for m in r["metiers_exemples"]])
        else:
            metiers = uniq([m for f in fa for m in fid[f]["metiers"]])
        metiers = [m for m in metiers if m in met_valides][:15]
        item = {"id": sid, "pays": pays, "code": code, "intitule": intitule, "filiere": filiere, "matieres_dominantes": matieres,
                "riasec": riasec, "domaines_ouverts": domaines, "remarque": remarque, "formations_accessibles": fa,
                "metiers_exemples": metiers, "source": source}
        if sid in par_id:
            par_id[sid].update(item)
        else:
            S["items"].append(item); par_id[sid] = item
        regles[sid] = (pays, proches, set(fa), "formations_accessibles" in sur)

    # Ordre : pays existants inchangés, Sénégal complété, puis Cameroun et Côte d'Ivoire (générales, techniques)
    ordre = {"GA": 0, "MA": 1, "SN": 2, "CM": 3, "CI": 4}
    pos = {s["id"]: i for i, s in enumerate(S["items"])}
    S["items"].sort(key=lambda s: (ordre.get(s["pays"], 9), pos[s["id"]]))

    meta = S["_meta"]
    meta.setdefault("orientation_fin_college", {}).update(META)
    meta["avertissement"] = ("Intitulés à confirmer chaque année auprès des ministères / offices du bac. Sénégal : réforme des séries en cours "
                             "(G → STEG, T1/T2 → STIDD ; une commission a proposé en février 2026 de regrouper STIDD et S3). "
                             "Cameroun et Côte d'Ivoire : listes reconstituées d'après la presse officielle faute de liste publiée par l'OBC et la DECO "
                             "(intitulés « à confirmer » signalés dans les remarques).")
    sn = par_id["sn-bac-stidd"]
    sn["remarque"] = "Remplace progressivement T1 (fabrication mécanique) et T2 (électrotechnique), encore au calendrier en 2025 et 2026."

    # Pays
    ids = {p["id"] for p in P["items"]}
    for p in PAYS:
        if p["id"] in ids:
            next(x for x in P["items"] if x["id"] == p["id"]).update(p)
        else:
            P["items"].append(p)

    # Recommandations dans les formations
    n = 0
    for f in Fo["items"]:
        sr = f.setdefault("series_recommandees", {})
        for sid, (pays, proches, fa, explicite) in regles.items():
            if f["id"] not in fa:
                continue
            ok = explicite or any(p in sr.get(p[:2].upper(), []) for p in proches)
            liste = sr.setdefault(pays, []) if ok else sr.get(pays)
            if ok and sid not in liste:
                liste.append(sid); n += 1
    for f in Fo["items"]:  # ordre stable des clés de pays
        sr = f["series_recommandees"]
        f["series_recommandees"] = {k: sr[k] for k in sorted(sr, key=lambda k: ordre.get(k, 9)) if sr[k]}

    sp.write_text(json.dumps(S, ensure_ascii=False, indent=2) + "\n")
    fp.write_text(json.dumps(Fo, ensure_ascii=False, indent=2) + "\n")
    pp.write_text(json.dumps(P, ensure_ascii=False, indent=2) + "\n")
    print(f"{len(CM)} séries du Cameroun, {len(CI)} de Côte d'Ivoire, {len(SN)} du Sénégal ajoutées ou mises à jour ; "
          f"{n} recommandations ajoutées aux formations")


if __name__ == "__main__":
    main()
