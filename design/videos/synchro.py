"""Recale presentation-eleves.html et presentation-accompagnement.html sur la voix : instants mesurés mot par mot
(assets/presentation/mots-*.json : [début, fin, mot, réplique], alignement forcé wav2vec2 français de torchaudio)."""
import json, re
Q1 = [["Je veux étudier","au Maroc","après le bac…","et je ne sais","*même pas par où","*commencer ?"],["Et comment","je choisis","une école","*sérieuse ?"],["D'accord,","mais ça coûte","*combien ?"],["Et s'il me faut","*une bourse ?"],["OK, ça me plaît !","Et pour","*candidater ?"],["Et je suis","les réponses","*sur mon","*téléphone ?"],["Allez, je","commence","*par le test !"]]
Q2 = [Q1[0],["Et si j'hésite","sur ma","*filière ?"],["D'accord, et","ça coûte","*combien ?"],["Et pour","*candidater ?"],["Mais une fois","acceptée,","je me débrouille","*toute seule ?"],["Même pour","*la carte","*de séjour ?"],["Allez, je crée","*mon compte !"]]
C1 = {1:["Commence par Navigoal !","Tu crées ton compte, c'est gratuit,","et tu fais le test d'orientation.","10 questions,","et tu découvres les métiers qui te ressemblent."],3:["Tu compares 103 écoles,","avec leur statut officiel","affiché sur chaque fiche."],5:["Tu fais ton devis en francs CFA :","scolarité, logement,","vie quotidienne, voyage.","Tout est détaillé,","et tu peux le montrer à tes parents."],7:["Les bourses et les réductions","annoncées par les écoles","sont réunies au même endroit."],9:["Tu ajoutes jusqu'à 10 formations","à ta liste de vœux,","et tu déposes ton dossier une seule fois.","Tu règles les frais de dossier,","un conseiller vérifie tout,","puis l'envoie aux écoles."],11:["Exactement !","Et si plusieurs écoles t'acceptent,","c'est toi qui choisis !"]}
C2 = {1:["Commence par Navigoal !","Tu crées ton compte gratuitement,","et tu compares 103 écoles,","avec leur statut officiel."],3:["Un test d'orientation gratuit peut t'aider,","mais il n'est pas obligatoire."],5:["Tu fais ton devis en francs CFA,","et tu repères les bourses","annoncées par les écoles."],7:["Un seul dossier,","jusqu'à 10 formations.","Tu règles les frais de dossier,","un conseiller vérifie tout,","puis l'envoie aux écoles."],9:["Non, on peut t'accompagner !","Ton billet d'avion à prix réduit,","l'accueil à l'aéroport,","la recherche de ton logement,","et tes démarches administratives sur place."],11:["Oui !","Tu choisis l'accompagnement qu'il te faut,","avec un conseiller."]}
A1 = [
 '{ a: %(1).2f, b: %(2).2f, bg: "#0b1a4f", n: "Étape 1 sur 6", t: "Fais le test", st: "10 questions, gratuit", v: [[0,"inscription",70,70],[7.95,"q0",130,130],[8.6,"q0s",130,130],[9.05,"q1",130,130],[9.55,"q1s",130,130],[9.98,"q2",130,130],[10.4,"q2s",130,130],[10.75,"q3s",130,130],[11.0,"profil",250,1700,11.1,1.3]], tap: [[8.5,279,425],[9.45,279,455],[10.3,111,425]] }',
 '{ a: %(3).2f, b: %(4).2f, bg: "#1a47f5", n: "Étape 2 sur 6", t: "Compare 103 écoles", st: "Le statut officiel de chacune", v: [[0,"ecoles",110,1150,15.45,1.3],[16.95,"ecole",60,60]], ring: [17.6,0,288,148,44] }',
 '{ a: %(5).2f, b: %(6).2f, bg: "#1a47f5", n: "Étape 3 sur 6", t: "Calcule ton budget", st: "Un devis détaillé, en francs CFA", v: [[0,"devis",330,330],[23.05,"devis",330,1120,23.1,1.1]], ex: 1 }',
 '{ a: %(7).2f, b: %(8).2f, bg: "#0b1a4f", n: "Étape 4 sur 6", t: "Repère les bourses", st: "Annoncées par les écoles", v: [[0,"bourses",520,1700,32.7,2.6]] }',
 '{ a: %(9).2f, b: %(10).2f, bg: "#1a47f5", n: "Étape 5 sur 6", t: "Envoie ton dossier", st: "Un seul dossier pour 10 vœux au plus", v: [[0,"voeux",70,70],[41.49,"dossier",70,70],[45.36,"verif",60,60]] }',
 '{ a: %(11).2f, b: %(12).2f, bg: "#1a47f5", n: "Étape 6 sur 6", t: "Choisis ton école", st: "Toutes les réponses au même endroit", v: [[0,"reponses",330,330],[51.25,"reponses",330,1560,51.3,1.6]], ex: 1 }']
A2 = [
 '{ a: %(1).2f, b: %(2).2f, bg: "#0b1a4f", n: "Étape 1 sur 4", t: "Compare 103 écoles", st: "Compte gratuit, statut officiel affiché", v: [[0,"inscription",70,70],[8.24,"ecoles",110,110],[8.55,"ecoles",110,1150,8.55,1.3],[10.12,"ecole",60,60]], ring: [10.82,0,288,148,44] }',
 '{ a: %(3).2f, b: %(4).2f, bg: "#1a47f5", n: "Facultatif", t: "Un test, si tu veux", st: "10 questions, gratuit", v: [[0,"q0",130,130],[15.45,"q0s",130,130],[16.1,"q1",130,130],[16.74,"profil",250,900,16.9,1.1]], tap: [[15.35,279,425]] }',
 '{ a: %(5).2f, b: %(6).2f, bg: "#0b1a4f", n: "Étape 2 sur 4", t: "Calcule ton budget", st: "Un devis en francs CFA, et les bourses", v: [[0,"devis",330,330],[21.5,"devis",330,1120,21.5,.8],[23.1,"bourses",520,1250,23.7,1.6]], ex: 1 }',
 '{ a: %(7).2f, b: %(8).2f, bg: "#1a47f5", n: "Étape 3 sur 4", t: "Envoie ton dossier", st: "Un seul dossier pour 10 formations au plus", v: [[0,"dossier",70,70],[28.36,"voeux",70,70],[31.56,"verif",60,60]] }']
nb = lambda x: re.sub(r" ([!?:…])", "\u00a0\\1", x)
def compte(tok):
    k = tok.replace("\u00a0", "").strip("!?:…,.")
    return 2 if k == "103" else 1
def fais(f, mots, Q, C, A, coul, frais):
    M = json.load(open(mots)); s = open(f).read()
    tour = [[m for m in M if m[3] == k] for k in range(14)]
    deb = {k: (0 if k == 0 else tour[k][0][0] - .08) for k in range(14)}
    ql = []
    for i, L in enumerate(Q):
        k = 2 * i; w = 0; o = []
        for x in L:
            n = len(nb(x.strip("*")).split(" ")); o.append([x.strip("*"), round(tour[k][w][0], 2), 1 if x[0] == "*" else 0, 116 if len(L) > 5 else 128 if len(L) == 4 else 142]); w += n
        assert w == len(tour[k]), (f, i, w, len(tour[k]))
        bg, r, c, c2, x0 = coul[i]
        ql.append(f'  {{ a: {deb[k]:.2f}, b: {deb[k+1]:.2f}, bg: "{bg}", r: "{r}", c: "{c}", c2: "{c2}", x: {x0}, l: {json.dumps(o, ensure_ascii=False)} }},')
    cl = []
    for k, L in C.items():
        w = 0; ph = []
        for x in L:
            m = []
            for tok in nb(x).split(" "): m.append([tok, tour[k][w][0]]); w += compte(tok)
            ph.append([m[0][1] - .04, tour[k][w-1][1] + .3, m])
        assert w == len(tour[k]), (f, k, w, len(tour[k]))
        for a, b in zip(ph, ph[1:]): a[1] = min(a[1] + .3, b[0])
        ph[-1][1] = min(ph[-1][1], deb[k+1])
        cl += [f"  [{a:.2f},{b:.2f},{json.dumps(m, ensure_ascii=False)}]," for a, b, m in ph]
    bloc = lambda nom, corps: globals().__setitem__("_", None) or (nom, corps)
    for nom, corps in (("Q", ql), ("A", ["  " + x % {str(k): v for k, v in deb.items()} + "," for x in A]), ("C", cl)):
        s, n = re.subn(rf"const {nom} = \[\n.*?\n\];", lambda m: f"const {nom} = [\n" + "\n".join(corps) + "\n];", s, flags=re.S); assert n == 1
    # sous-titres : mot surligné à l'instant où il est prononcé
    s, n = re.subn(r"  \{ const c = C\.find.*?\n", lambda m: '  { const c = C.find((c) => t >= c[0] && t < c[1]), el = $("cap"); el.innerHTML = !c ? "" : "<span>" + c[2].map(([x, d], j) => `<i class="${t >= d - .03 && (j === c[2].length - 1 || t < c[2][j + 1][1] - .03) ? "on" : ""}">${x}</i>`).join(" ") + "</span>"; }\n', s); assert n == 1
    s = re.sub(r"mot\(s, t - q\.l\[k\]\[1\][^)]*\)+", "mot(s, t - q.l[k][1] + (i === 0 && k === 0 ? .4 : .07))", s, count=1).replace("(i === 0 && k === 0 ? .4 : .07)); });\n  A.forEach", "(i === 0 && k === 0 ? .4 : .07))); });\n  A.forEach") if False else re.sub(r"\(i === 0 && k === 0 \? \.4 : \.\d+\)", "(i === 0 && k === 0 ? .4 : .07)", s)
    # fin
    F = deb[13]; m13 = tour[13]
    s, n = re.subn(r"on = t >= [\d.]+; voir\(f, on\); if \(on\) \{ const u = t - [\d.]+;", f"on = t >= {F:.2f}; voir(f, on); if (on) {{ const u = t - {F:.2f};", s); assert n == 1
    s, n = re.subn(r'mot\(\$\("f1"\), u - [\d.]+\)', f'mot($("f1"), u - {m13[1][0]-F:.2f})', s); assert n == 1
    s, n = re.subn(r'mot\(\$\("f3"\), u - [\d.]+, 50\)', f'mot($("f3"), u - {m13[5][0]-F:.2f}, 50)', s); assert n == 1
    z = m13[3][1] - F + .1
    s = re.sub(r"const y = eb\(p\(u, [\d.]+", f"const y = eb(p(u, {z:.2f}", s)
    s = re.sub(r"\(u - 1\.75\)", f"(u - {z:.2f})", s); s = re.sub(r"u > 2\.3 \?", f"u > {z+.5:.2f} ?", s); s = re.sub(r"\(u - 2\.3\) \* 6", f"(u - {z+.5:.2f}) * 6", s)
    a, b = frais
    s, n = re.subn(r'\{ const z = eb\(p\(t, [\d.]+, \.35\)\); frais\.style\.opacity = t < [\d.]+ \? clamp\(\(t - [\d.]+\) / \.12\) : 1 - p\(t, [\d.]+, \.15\);', f'{{ const z = eb(p(t, {a}, .35)); frais.style.opacity = t < {b} ? clamp((t - {a}) / .12) : 1 - p(t, {b}, .15);', s); assert n == 1
    return s, deb
P = [("#1a47f5","#ffc21f","#fff","#ffc21f",0),("#ffc21f","#1a47f5","#0b1a4f","#1a47f5",60),("#0b1a4f","#1a47f5","#fff","#ffc21f",-60),("#1a47f5","#ffc21f","#fff","#ffc21f",60),("#ffc21f","#1a47f5","#0b1a4f","#1a47f5",-40),("#0b1a4f","#1a47f5","#fff","#ffc21f",40),("#1a47f5","#ffc21f","#fff","#ffc21f",0)]
D = "assets/presentation/"
f = "presentation-eleves.html"; s, d = fais(f, D+"mots-eleves.json", Q1, C1, A1, P, (43.9, 45.25)); s = s.replace("Étape ${s.n} sur 6", "${s.n}"); open(f, "w").write(s)
f = "presentation-accompagnement.html"; s, d = fais(f, D+"mots-accompagnement.json", Q2, C2, A2, P, (30.1, 31.45))
s = re.sub(r"const ACC = \[\n.*?\n\];", lambda m: '''const ACC = [
  [38.05, IMG + "navitravel.jpg", "50% 0%", "", ""],
  [39.45, "../../assets/photos/navitravel/hublot.jpg", "50% 45%", "Ton billet d'avion", "à prix réduit"],
  [41.2, "../../assets/photos/navitravel/arrivee.jpg", "50% 12%", "L'accueil", "à l'aéroport"],
  [42.6, IMG + "navilease.jpg", "50% 0%", "Ton logement", "on le cherche avec toi"],
  [44.02, "../../assets/photos/navitravel/passeport.jpg", "50% 50%", "Tes démarches", "administratives, sur place"],
];''', s, flags=re.S)
s = s.replace('<div class="leg"><b class="anton">${c[3]}</b><span>${c[4]}</span></div>', '${c[3] ? `<div class="leg"><b class="anton">${c[3]}</b><span>${c[4]}</span></div>` : ""}')
s = re.sub(r"const ta = j \? ACC\[j\]\[0\] : 38\.0", "const ta = ACC[j][0]", s)
s = re.sub(r'const on = t >= [\d.]+ && t < [\d.]+, el = \$\("acc"\)', f'const on = t >= {d[9]:.2f} && t < {d[10]:.2f}, el = $("acc")', s); s = re.sub(r"clamp\(\(t - 37\.\d+\) / \.18\)", f"clamp((t - {d[9]:.2f}) / .18)", s)
s = re.sub(r'const on = t >= [\d.]+ && t < [\d.]+, el = \$\("lis"\)', f'const on = t >= {d[11]:.2f} && t < {d[12]:.2f}, el = $("lis")', s); s = re.sub(r"t - 48\.\d+ - \(4 - j\)", f"t - {d[11]:.2f} - (4 - j)", s)
s = re.sub(r"\(eb\(p\(t, ta, \.4\)\)", "(eb(p(t, ta, .4))", s)
open(f, "w").write(s)
