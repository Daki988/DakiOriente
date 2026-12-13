#!/usr/bin/env python3
"""Veille des recherches Google des pays d'origine des élèves (Gabon, Congo, Cameroun, Burkina, Côte d'Ivoire, Mauritanie, Comores, Djibouti, Madagascar) pour le référencement de Navigoal.

Toutes les deux semaines (tâche programmée), ce script :
1. relève les suggestions de Google (autocomplétion, `gl=ga` par défaut) pour une liste de débuts de recherche
   liés aux études : c'est ce que les élèves tapent vraiment ;
2. garde celles qui parlent d'études, de bourses, d'orientation, du Maroc… et écarte le bruit (bourse = marchés…) ;
3. compare au relevé précédent (`data/sources/recherches/suggestions_<pays>_<date>.json`) : nouvelles recherches ;
4. regarde si le site y répond déjà (titres et sous-titres des pages du plan du site, hors fiches du catalogue) ;
5. tente Google Trends (requêtes en hausse) — Google bloque souvent les serveurs (429) : on s'en passe alors.

Sortie : le relevé du jour dans data/sources/recherches/ et un rapport Markdown (nouvelles recherches non couvertes,
avec la page la plus proche) dans data/sources/recherches/rapport_<pays>_<date>.md. Rien n'est modifié sur le site :
l'ajout des questions aux pages se fait ensuite, relu (voir docs/audit-seo-2026-12-13.md, méthode « page 2 → page 1 »).

Usage : python3 scripts/veille_recherches.py [--pays ga] [--site https://navigoal.net] [--sans-trends]
"""
import argparse
import datetime as dt
import glob
import html
import json
import os
import re
import subprocess
import sys
import time
import unicodedata
import urllib.parse
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DOSSIER = os.path.join(ROOT, "data", "sources", "recherches")
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36"

# Débuts de recherche communs à tous les pays (études au Maroc, orientation, bourses, démarches).
DEBUTS = [
    "comment étudier au maroc", "étudier au maroc", "études au maroc", "école privée maroc",
    "université maroc", "école au maroc", "frais de scolarité", "bourse pour étudier",
    "bourse d'étude", "bourse maroc", "visa maroc", "visa étudiant", "carte de séjour maroc", "logement étudiant maroc",
    "orientation après le bac", "filière après le bac", "quel métier", "quelle filière", "quelle école", "test d'orientation",
    "série", "bts maroc", "licence maroc", "master maroc", "médecine maroc",
    "pharmacie maroc", "infirmier maroc", "école de commerce maroc", "école d'ingénieur maroc", "architecture maroc",
    "inscription école", "inscription université", "concours", "étudier à casablanca", "étudier à rabat",
    "étudier à marrakech", "étudier à fès", "combien coûte", "comment s'inscrire",
]
# Pays suivis : code Google (gl), nom tel qu'on le tape, gentilé, débuts de recherche propres au pays.
PAYS = {
    "ga": ("gabon", "gabonais", ["bourse anbg", "anbg", "e bourse"]),
    "cg": ("congo", "congolais", ["bourse congo brazzaville"]),
    "cm": ("cameroun", "camerounais", ["bourse minesup", "gce a level"]),
    "bf": ("burkina", "burkinabè", ["bourse cioscpb", "bourse burkina faso"]),
    "ci": ("côte d'ivoire", "ivoirien", ["bourse dob", "bourse côte d'ivoire"]),
    "mr": ("mauritanie", "mauritanien", ["bourse mauritanie"]),
    "km": ("comores", "comorien", ["bourse comores"]),
    "dj": ("djibouti", "djiboutien", ["bourse djibouti"]),
    "mg": ("madagascar", "malgache", ["bourse madagascar"]),
}
TOUS = ",".join(PAYS)


def debuts(pays):
    nom, gentile, propres = PAYS[pays]
    return DEBUTS + [f"étudiant {gentile}", f"bac {nom}", f"résultat bac {nom}", f"orientation {nom}"] + propres


SUFFIXES = [""] + [" " + c for c in "abcdefghilmopqrstv"]

PERTINENT = re.compile(r"maroc|anbg|brazzaville|burkina|cameroun|comores|congo|djibouti|gabon|ivoire|madagascar|mauritanie|minesup|e[- ]?bourse|bourse (d.?[ée]tude|pour [ée]tudi|anbg|de coop|amci)|\\bbac\\b|orientation|"
                       r"[ée]tudi|universit|fili[èe]re|\\bbts\\b|licence|master|[ée]cole|campus|concours|visa [ée]tudiant|"
                       r"frais de scolarit|logement [ée]tudiant", re.I)
BRUIT = re.compile(r"bourse (en direct|de paris|en hausse|en baisse|aujourd|new york|nvidia|meta|microsoft|broadcom|tesla)|"
                   r"en bourse|action |\\betf\\b|crypto|ps[45]|basic fit|vinted|facebook|instagram|tiktok|telegram|betclic|"
                   r"betpawa|bet223|google tv|the voice|lidl|caf\\b|forem|pôle emploi|france travail|club med|med radio|"
                   r"foot|islamique|à vendre|belge|française au maroc|gta|roue de la fortune|[ée]lectora|primaire de|"
                   r"\\bm6\\b|tf1|journ[ée]e d.appel|permis de conduire|auto[- ]?[ée]cole|maternelle|cr[èe]che|"
                   r"coll[èe]ge|parcoursup|\\bcpf\\b|\\bcned\\b|ecole directe|pronote", re.I)
PRIORITE = re.compile(r"maroc|anbg|brazzaville|burkina|cameroun|comores|congo|djibouti|gabon|ivoire|madagascar|mauritanie|minesup|\\bbac\\b|bourse|orientation|[ée]tudiant [ée]tranger|africain", re.I)
MOTS_VIDES = set("a à au aux avec ce comment de des du en est et faut il la le les ma mon ou où par pour qu que quel quelle "
                 "quels quelles qui sans se son sur ta ton un une est-ce combien après apres l d".split())


def sans_accents(t):
    return "".join(c for c in unicodedata.normalize("NFD", t.lower()) if unicodedata.category(c) != "Mn")


def get(url, timeout=15):
    """Lecture par curl : le contrôle anti-robots de l'hébergeur (LWS) refuse les requêtes de Python (403)."""
    r = subprocess.run(["curl", "-sS", "--fail", "--max-time", str(timeout), "-A", UA, "-H", "Accept-Language: fr", url],
                       capture_output=True)
    if r.returncode:
        raise RuntimeError(f"curl {r.returncode} : {r.stderr.decode()[:120].strip()}")
    return r.stdout.decode("utf-8", "replace")


def suggestions(pays):
    vues = {}
    for debut in debuts(pays):
        for suf in SUFFIXES:
            q = debut + suf
            url = f"https://suggestqueries.google.com/complete/search?client=firefox&hl=fr&gl={pays}&q={urllib.parse.quote(q)}"
            try:
                for s in json.loads(get(url, 10))[1]:
                    vues.setdefault(s.strip(), debut)
            except Exception as e:  # coupure ponctuelle : on continue
                print("suggestion manquée :", q, e, file=sys.stderr)
                time.sleep(3)
            time.sleep(0.3)
    return {s: d for s, d in vues.items() if PERTINENT.search(s) and not BRUIT.search(s)}


def trends(pays):
    """Requêtes en hausse sur Google Trends (12 mois). Vide si Google refuse (fréquent depuis un serveur)."""
    try:
        from pytrends.request import TrendReq
    except ImportError:
        return {"erreur": "pytrends absent (pip install pytrends)"}
    out = {}
    try:
        t = TrendReq(hl="fr-FR", tz=-60, timeout=(10, 30))
        for g in ["bourse", "anbg", "orientation", "maroc", "bac"]:
            t.build_payload([g], timeframe="today 12-m", geo=pays.upper())
            rq = t.related_queries()[g]
            out[g] = rq["rising"]["query"].head(15).tolist() if rq["rising"] is not None else []
            time.sleep(20)
    except Exception as e:
        out["erreur"] = str(e)[:200]
    return out


def pages_du_site(site):
    """Titres et sous-titres des pages éditoriales (hors fiches du catalogue, trop nombreuses et hors sujet ici)."""
    plan = get(site.rstrip("/") + "/sitemap.xml")
    urls = [u for u in re.findall(r"<loc>([^<]+)</loc>", plan)
            if not re.search(r"/(etablissements|formations|metiers|navilease/residences)/[^/]+/$", u) and "/cgu" not in u]
    pages = {}
    for u in urls:
        try:
            h = get(u)
        except Exception:
            continue
        titres = [html.unescape(re.sub(r"<[^>]+>", "", x)).strip() for x in re.findall(r"<(?:title|h1|h2|h3)[^>]*>(.*?)</(?:title|h1|h2|h3)>", h, re.S)]
        pages[urllib.parse.urlparse(u).path] = [t for t in titres if t]
        time.sleep(0.7)  # sous la limite anti-aspiration du site (90 pages par minute)
    return pages


def mots(t):
    return {m for m in re.findall(r"[a-z0-9]+", sans_accents(t)) if m not in MOTS_VIDES and len(m) > 1}


def couverture(requete, pages):
    """Page dont un titre contient tous les mots utiles de la requête (couverte), sinon la plus proche."""
    m = mots(requete)
    meilleure, score = None, 0.0
    for chemin, titres in pages.items():
        for t in titres:
            mt = mots(t)
            if m and m <= mt:
                return True, chemin, t
            s = len(m & mt) / max(1, len(m))
            if s > score:
                meilleure, score = (chemin, t), s
    return False, (meilleure or ("", ""))[0], (meilleure or ("", ""))[1]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--pays", default=TOUS, help=f"codes séparés par des virgules (défaut : {TOUS})")
    ap.add_argument("--site", default="https://navigoal.net")
    ap.add_argument("--sans-trends", action="store_true")
    a = ap.parse_args()
    os.makedirs(DOSSIER, exist_ok=True)
    jour = dt.date.today().isoformat()
    pages = pages_du_site(a.site)  # lues une seule fois pour tous les pays
    for pays in [p.strip() for p in a.pays.split(",") if p.strip()]:
        if pays not in PAYS:
            print("pays inconnu :", pays, file=sys.stderr)
            continue
        rapport_pays(pays, pages, jour, a.sans_trends)


def rapport_pays(pays, pages, jour, sans_trends):
    avant = sorted(f for f in glob.glob(os.path.join(DOSSIER, f"suggestions_{pays}_*.json")) if not f.endswith(f"_{jour}.json"))
    precedent = json.load(open(avant[-1], encoding="utf-8")) if avant else {}
    actuelles = suggestions(pays)
    json.dump(dict(sorted(actuelles.items())), open(os.path.join(DOSSIER, f"suggestions_{pays}_{jour}.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=0)
    nouvelles = set(actuelles) - set(precedent)

    lignes_nc, lignes_c = [], []
    for s in sorted(nouvelles if precedent else actuelles, key=lambda s: (-len(PRIORITE.findall(s)), -len(s.split()), s)):
        ok, chemin, titre = couverture(s, pages)
        (lignes_c if ok else lignes_nc).append(f"| {s} | {len(s.split())} | {chemin} | {titre[:70]} |")

    tr = {} if sans_trends else trends(pays)
    nom = PAYS[pays][0]
    rapport = [f"# Veille des recherches : {nom} ({pays.upper()}), {jour}", "",
               f"- Suggestions pertinentes relevées : {len(actuelles)} ; relevé précédent : {os.path.basename(avant[-1]) if avant else 'aucun (premier relevé)'}",
               f"- Nouvelles depuis le relevé précédent : {len(nouvelles) if precedent else 'sans objet'}",
               f"- Sans réponse sur le site : {len(lignes_nc)} (classées : Maroc, pays d'origine, bac, bourses d'abord)",
               f"- Pages du site lues : {len(pages)}", "",
               "## À traiter : recherches sans réponse sur le site", "",
               "Méthode : choisir celles qui concernent vraiment Navigoal, écrire la question mot pour mot en sous-titre de la page la plus",
               "proche et y répondre dans les deux premières phrases, **uniquement avec des faits des référentiels** (data/referentiels).", "",
               "| Recherche | Mots | Page la plus proche | Titre proche |", "|---|---|---|---|", *lignes_nc[:200], "",
               f"## Déjà couvertes ({len(lignes_c)})", "", "| Recherche | Mots | Page | Titre |", "|---|---|---|---|", *lignes_c[:60], "",
               "## Google Trends (requêtes en hausse, 12 mois)", "", "```", json.dumps(tr, ensure_ascii=False, indent=1), "```", ""]
    chemin = os.path.join(DOSSIER, f"rapport_{pays}_{jour}.md")
    open(chemin, "w", encoding="utf-8").write("\n".join(rapport))
    print(f"{pays} : {len(actuelles)} suggestions, {len(lignes_nc)} sans réponse, rapport : {os.path.relpath(chemin, ROOT)}", flush=True)


if __name__ == "__main__":
    sys.exit(main())
