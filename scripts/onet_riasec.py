#!/usr/bin/env python3
"""Relève le code RIASEC officiel de chaque métier depuis O*NET, gratuitement.

Suite de `onet_correspondance.py`, qui a rapproché les 96 métiers des occupations O*NET hors ligne.
Ce script lit la page publique de chaque occupation et y prend la ligne « Interest code: ISC ».

Pourquoi en direct plutôt que par un fournisseur de données : la base téléchargeable d'O*NET ne contient
plus les scores RIASEC par métier depuis la version 31.1, et la voie facturée s'est heurtée au solde de
crédits le 19/12/2026. La page publique, elle, est libre d'accès et porte l'information telle quelle.

O*NET OnLine, U.S. Department of Labor / ETA, licence CC BY 4.0 — l'attribution doit suivre la donnée.

Usage : python3 scripts/onet_riasec.py [--entree data/sources/onet/correspondance.csv] [--pause 1.5]
"""
import argparse
import csv
import pathlib
import re
import subprocess
import sys
import time

RACINE = pathlib.Path(__file__).resolve().parent.parent
UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"
# « Interest code: » suivi d'éventuelles balises puis du code. Un code peut n'avoir qu'UNE lettre
# (occupation à intérêt dominant unique) : l'oublier a fait manquer cinq métiers au premier passage.
CODE = re.compile(r"Interest code:\s*(?:<[^>]+>\s*)*([RIASEC]{1,3})\b")


def lire(code: str) -> str | None:
    """Code Holland d'une occupation, ou None si la page ne le porte pas."""
    url = f"https://www.onetonline.org/link/summary/{code}"
    r = subprocess.run(["curl", "-sS", "-m", "45", "-A", UA, url], capture_output=True, text=True)
    if r.returncode != 0:
        return None
    m = CODE.search(r.stdout)
    return m.group(1) if m else None


def main() -> int:
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("--entree", default="data/sources/onet/correspondance.csv")
    a.add_argument("--pause", type=float, default=1.5, help="secondes entre deux pages (politesse)")
    a.add_argument("--appliquer", action="store_true", help="écrire les codes relevés dans le référentiel")
    o = a.parse_args()
    if o.appliquer:
        return appliquer()

    f = RACINE / o.entree
    lignes = list(csv.DictReader(f.open(encoding="utf-8")))
    cache: dict[str, str | None] = {}
    trouves = manques = 0
    for i, l in enumerate(lignes, 1):
        c = l["onet_code"]
        if not c:
            continue
        if c not in cache:
            cache[c] = lire(c)
            time.sleep(o.pause)
        l["riasec_onet"] = cache[c] or ""
        if cache[c]:
            trouves += 1
        else:
            manques += 1
            print(f"  introuvable : {l['nom']} ({c})", file=sys.stderr)
        if i % 20 == 0:
            print(f"  {i}/{len(lignes)}…", file=sys.stderr)

    with f.open("w", encoding="utf-8", newline="") as g:
        w = csv.DictWriter(g, fieldnames=list(lignes[0]))
        w.writeheader()
        w.writerows(lignes)

    # Ce que ça change : nombre de combinaisons distinctes, avant et après.
    avant = len({l["riasec_actuel"] for l in lignes if l["riasec_actuel"]})
    apres = len({l["riasec_onet"] for l in lignes if l["riasec_onet"]})
    change = sum(1 for l in lignes if l["riasec_onet"] and l["riasec_onet"] != l["riasec_actuel"])
    print(f"\n{trouves} codes relevés, {manques} introuvables.")
    print(f"Combinaisons distinctes : {avant} (actuelles) → {apres} (O*NET). Métiers dont le code change : {change}.")
    print(f"→ {f.relative_to(RACINE)}")
    return 0




def appliquer() -> int:
    """Écrit les codes relevés dans data/referentiels/metiers.json (option --appliquer)."""
    import json
    corr = {l["metier"]: l for l in csv.DictReader((RACINE / "data/sources/onet/correspondance.csv").open(encoding="utf-8"))}
    f = RACINE / "data" / "referentiels" / "metiers.json"
    d = json.loads(f.read_text(encoding="utf-8"))
    items = d["items"]
    change = garde = 0
    for m in items:
        l = corr.get(m["id"].removeprefix("met-"))
        if not l or not l["riasec_onet"]:
            garde += 1          # pas de source : on ne touche pas au code posé à la main
            continue
        neuf = list(l["riasec_onet"])
        if neuf != m["riasec"]:
            m["riasec"] = neuf
            change += 1
    f.write_text(json.dumps(d, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"metiers.json : {change} codes remplacés, {garde} laissés tels quels (sans source O*NET).")
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
