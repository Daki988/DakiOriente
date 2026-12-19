#!/usr/bin/env python3
"""Rapproche les 96 métiers de Navigoal des occupations officielles O*NET, hors ligne.

Pourquoi : les codes RIASEC du référentiel ont été posés à la main et ne portent que 28 combinaisons
distinctes pour 96 métiers (relevé du 19/12/2026), ce qui plafonne la précision du test d'orientation.
O*NET (ministère du Travail américain, licence CC BY 4.0) publie le code Holland officiel de chaque
occupation : c'est une source vérifiable, à la place d'un jugement.

Ce script ne fait QUE la correspondance, gratuitement, à partir de la liste officielle des occupations
(`occupation_data.csv` du paquet db_*_csv téléchargé sur onetcenter.org/database.html). Il écrit un tableau
à relire : aucune donnée n'est modifiée, aucun appel réseau n'est fait. La lecture des codes RIASEC eux-mêmes
est une seconde étape, facturée, à lancer seulement sur les correspondances validées.

Usage : python3 scripts/onet_correspondance.py <dossier db_XX_csv> [--sortie data/sources/onet/correspondance.csv]
"""
import argparse
import csv
import difflib
import json
import pathlib
import sys

RACINE = pathlib.Path(__file__).resolve().parent.parent

# Intitulé anglais visé pour chaque métier du référentiel. Écrit à la main : c'est le seul endroit qui
# demande un jugement, et c'est précisément ce que la relecture doit contrôler.
VISE = {
    "medecin-generaliste": "Family Medicine Physicians",
    "medecin-specialiste": "Pediatricians, General",
    "pharmacien": "Pharmacists",
    "chirurgien-dentiste": "Dentists, General",
    "infirmier": "Registered Nurses",
    "sage-femme": "Midwives",
    "technicien-laboratoire": "Medical and Clinical Laboratory Technicians",
    "kinesitherapeute": "Physical Therapists",
    "epidemiologiste": "Epidemiologists",
    "veterinaire": "Veterinarians",
    "developpeur-web-mobile": "Web Developers",
    "ingenieur-logiciel": "Software Developers",
    "data-analyst": "Data Scientists",
    "data-scientist": "Data Scientists",
    "admin-reseaux": "Network and Computer Systems Administrators",
    "expert-cybersecurite": "Information Security Analysts",
    "ingenieur-telecoms": "Telecommunications Engineering Specialists",
    "ux-ui-designer": "Web and Digital Interface Designers",
    "chef-projet-digital": "Project Management Specialists",
    "technicien-support": "Computer User Support Specialists",
    "electricien-electrotechnicien": "Electrical and Electronics Repairers, Commercial and Industrial Equipment",
    "technicien-maintenance": "Industrial Machinery Mechanics",
    "ingenieur-electricien": "Electrical Engineers",
    "ingenieur-mecanique": "Mechanical Engineers",
    "ingenieur-genie-industriel": "Industrial Engineers",
    "ingenieur-procedes": "Chemical Engineers",
    "automaticien": "Robotics Engineers",
    "mecanicien-auto": "Automotive Service Technicians and Mechanics",
    "ingenieur-textile": "Textile Knitting and Weaving Machine Setters, Operators, and Tenders",
    "ingenieur-genie-civil": "Civil Engineers",
    "conducteur-travaux": "Construction Managers",
    "architecte": "Architects, Except Landscape and Naval",
    "urbaniste": "Urban and Regional Planners",
    "geometre-topographe": "Surveyors",
    "dessinateur-projeteur": "Architectural and Civil Drafters",
    "geologue": "Geoscientists, Except Hydrologists and Geographers",
    "ingenieur-mines": "Mining and Geological Engineers, Including Mining Safety Engineers",
    "ingenieur-petrolier": "Petroleum Engineers",
    "technicien-energies-renouvelables": "Solar Photovoltaic Installers",
    "ingenieur-agronome": "Agricultural Engineers",
    "technicien-agricole": "Agricultural Technicians",
    "entrepreneur-agricole": "Farmers, Ranchers, and Other Agricultural Managers",
    "ingenieur-eaux-forets": "Foresters",
    "charge-environnement": "Environmental Scientists and Specialists, Including Health",
    "technicien-peche": "Fishing and Hunting Workers",
    "statisticien": "Statisticians",
    "chercheur": "Postsecondary Teachers, All Other",
    "actuaire": "Actuaries",
    "comptable": "Bookkeeping, Accounting, and Auditing Clerks",
    "expert-comptable": "Accountants and Auditors",
    "auditeur": "Accountants and Auditors",
    "controleur-gestion": "Financial Managers",
    "analyste-financier": "Financial and Investment Analysts",
    "charge-clientele-banque": "Loan Officers",
    "agent-mobile-money": "Financial Clerks, All Other",
    "chef-projet": "Project Management Specialists",
    "responsable-rh": "Human Resources Managers",
    "assistant-direction": "Executive Secretaries and Executive Administrative Assistants",
    "entrepreneur": "General and Operations Managers",
    "consultant": "Management Analysts",
    "commercial": "Sales Representatives, Wholesale and Manufacturing, Except Technical and Scientific Products",
    "responsable-marketing": "Marketing Managers",
    "community-manager": "Market Research Analysts and Marketing Specialists",
    "gestionnaire-ecommerce": "Online Merchants",
    "logisticien": "Logisticians",
    "transitaire": "Cargo and Freight Agents",
    "pilote-ligne": "Airline Pilots, Copilots, and Flight Engineers",
    "controleur-aerien": "Air Traffic Controllers",
    "technicien-maintenance-aero": "Aircraft Mechanics and Service Technicians",
    "avocat": "Lawyers",
    "magistrat": "Judges, Magistrate Judges, and Magistrates",
    "notaire": "Title Examiners, Abstractors, and Searchers",
    "juriste-entreprise": "Lawyers",
    "administrateur-civil": "General and Operations Managers",
    "diplomate": "Political Scientists",
    "inspecteur-impots": "Tax Examiners and Collectors, and Revenue Agents",
    "enseignant-secondaire": "Secondary School Teachers, Except Special and Career/Technical Education",
    "instituteur": "Elementary School Teachers, Except Special Education",
    "conseiller-orientation": "Educational, Guidance, and Career Counselors and Advisors",
    "psychologue": "Clinical and Counseling Psychologists",
    "travailleur-social": "Child, Family, and School Social Workers",
    "sociologue": "Sociologists",
    "traducteur-interprete": "Interpreters and Translators",
    "bibliothecaire-documentaliste": "Librarians and Media Collections Specialists",
    "coach-sportif": "Coaches and Scouts",
    "officier-militaire": "First-Line Supervisors of Police and Detectives",
    "journaliste": "News Analysts, Reporters, and Journalists",
    "charge-communication": "Public Relations Specialists",
    "realisateur-monteur": "Film and Video Editors",
    "graphiste": "Graphic Designers",
    "artiste-plasticien": "Fine Artists, Including Painters, Sculptors, and Illustrators",
    "gestionnaire-patrimoine-culturel": "Curators",
    "styliste": "Fashion Designers",
    "gestionnaire-hotel": "Lodging Managers",
    "agent-tourisme": "Tour Guides and Escorts",
    "chef-cuisinier": "Chefs and Head Cooks",
}


def main() -> int:
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("base", help="dossier db_XX_Y_csv extrait de onetcenter.org")
    a.add_argument("--sortie", default="data/sources/onet/correspondance.csv")
    o = a.parse_args()

    fichier = pathlib.Path(o.base) / "occupation_data.csv"
    if not fichier.exists():
        print(f"Introuvable : {fichier}\nTélécharger db_XX_Y_csv.zip sur https://www.onetcenter.org/database.html", file=sys.stderr)
        return 1
    with fichier.open(encoding="utf-8-sig", newline="") as f:
        occupations = [(r["O*NET-SOC Code"], r["Title"], r.get("Description", "")) for r in csv.DictReader(f)]
    titres = {t: (c, d) for c, t, d in occupations}

    metiers = json.loads((RACINE / "web" / "src" / "data" / "metiers.json").read_text(encoding="utf-8"))
    lignes, exacts, approches, absents = [], 0, 0, 0
    for m in metiers:
        cle = m["id"].removeprefix("met-")
        vise = VISE.get(cle, "")
        code = titre = ""
        score = 0.0
        if vise and vise in titres:
            code, _ = titres[vise]
            titre, score = vise, 1.0
            exacts += 1
        elif vise:
            proche = difflib.get_close_matches(vise, list(titres), n=1, cutoff=0.6)
            if proche:
                titre = proche[0]
                code = titres[titre][0]
                score = round(difflib.SequenceMatcher(None, vise, titre).ratio(), 2)
                approches += 1
        if not code:
            absents += 1
        lignes.append({
            "metier": cle, "nom": m["nom"], "domaine": m["domaine"].removeprefix("dom-"),
            "riasec_actuel": "".join(m.get("riasec", [])),
            "onet_vise": vise, "onet_retenu": titre, "onet_code": code,
            "correspondance": "exacte" if score == 1.0 else ("approchée" if code else "AUCUNE"),
            "score": score,
            "lien": f"https://www.onetonline.org/link/summary/{code}" if code else "",
            "riasec_onet": "", "valide": "",  # remplis à l'étape suivante / par la relecture
        })

    sortie = RACINE / o.sortie
    sortie.parent.mkdir(parents=True, exist_ok=True)
    with sortie.open("w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(lignes[0]))
        w.writeheader()
        w.writerows(lignes)
    print(f"{len(lignes)} métiers · correspondance exacte {exacts} · approchée {approches} · aucune {absents}")
    print(f"→ {sortie.relative_to(RACINE)}")
    for l in lignes:
        if l["correspondance"] != "exacte":
            print(f"  à relire : {l['nom'][:38]:<40} visé « {l['onet_vise']} » → {l['onet_retenu'] or '—'} ({l['score']})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
