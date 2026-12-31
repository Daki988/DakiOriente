// Fichier de démarrage pour cPanel « Setup Node.js App » (Phusion Passenger).
// Charge les variables du fichier .env (si elles ne sont pas déjà définies dans cPanel), applique une nouvelle version
// si besoin (sauvegarde, migrations, données de référence), puis lance le serveur Next.js autonome.
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

// Clé de Navi (31/12/2026) : seule variable pour laquelle le secret GitHub l'emporte sur le .env, afin de la remplacer
// depuis GitHub sans toucher au serveur (la clé restée dans le .env était refusée par Anthropic).
try {
  const m = /^ANTHROPIC_API_KEY=(\S+)\s*$/m.exec(fs.readFileSync(path.join(__dirname, ".env.github"), "utf8"));
  if (m) process.env.ANTHROPIC_API_KEY = m[1];
} catch { /* pas de .env.github : .env seul */ }
// .env (réglé à la main, prioritaire) puis .env.github (clés déposées par la mise en ligne depuis les secrets GitHub).
for (const envFile of [path.join(__dirname, ".env"), path.join(__dirname, ".env.github")]) if (fs.existsSync(envFile)) {
  for (const ligne of fs.readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(ligne);
    if (m && !ligne.trim().startsWith("#") && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, "$2");
  }
}
process.env.NODE_ENV = process.env.NODE_ENV || "production";
// Journal des démarrages et mises à jour, lisible par FTP (les journaux de l'hébergeur ne sont pas accessibles).
const DEMARRE = Date.now();
const journal = (m) => { try { fs.appendFileSync(path.join(__dirname, "demarrages.log"), `${new Date().toISOString()} [${process.pid}] ${m}\n`); } catch { /* */ } };
journal(`démarrage (parent ${process.ppid}, ${process.argv.slice(1).join(" ")}, dossier ${process.cwd()})`);
const trafic = { recues: 0, enCours: 0, derniere: Date.now() }; // noté au journal à chaque arrêt, pour en comprendre la cause
// Arrêts (13/12/2026, page « queue full » de l'hébergeur) : chaque arrêt est noté avec sa cause, sa durée de vie et
// la mémoire. Un démarrage sans ligne « arrêt » avant lui = processus tué sans préavis (SIGKILL, limite de mémoire
// de l'hébergeur). Journal ramené à son dernier mégaoctet au-delà de 5 Mo.
{
  const f = path.join(__dirname, "demarrages.log");
  try { if (fs.statSync(f).size > 5e6) { const t = fs.readFileSync(f); fs.writeFileSync(f, t.subarray(t.length - 1e6)); } } catch { /* */ }
  const debut = Date.now(); let pic = 0;
  const mo = (n) => Math.round(n / 1048576);
  setInterval(() => { pic = Math.max(pic, process.memoryUsage().rss); }, 15000).unref();
  const etat = () => `après ${Math.round((Date.now() - debut) / 1000)} s, ${trafic.recues} requêtes (${trafic.enCours} en cours, dernière il y a ${Math.round((Date.now() - trafic.derniere) / 1000)} s), mémoire ${mo(process.memoryUsage().rss)} Mo (pic ${mo(Math.max(pic, process.memoryUsage().rss))} Mo)`;
  let note = false;
  for (const sig of ["SIGTERM", "SIGINT", "SIGHUP"]) process.on(sig, () => {
    if (!note) { note = true; journal(`arrêt demandé (${sig}) ${etat()}`); }
    if (process.listenerCount(sig) === 1) process.exit(0); // aucun autre gestionnaire (Next) : arrêt comme par défaut
  });
  process.on("exit", (code) => { if (!note) journal(`sortie (code ${code}) ${etat()}`); });
}
process.env.HOSTNAME = process.env.APP_HOSTNAME || "0.0.0.0"; // Passenger fournit PORT et relaie les requêtes
if (!process.env.STORAGE_DIR) process.env.STORAGE_DIR = path.join(__dirname, "stockage");
process.chdir(__dirname);

// Nouvelle version déposée (mise en ligne automatique par FTP, ou paquet ZIP) : version.txt diffère de la dernière
// version appliquée. On sauvegarde, on migre, on recharge les référentiels, une seule fois par version.
// En cas d'échec des migrations, la version n'est pas marquée comme appliquée : nouvel essai au prochain démarrage.
const fichierVersion = path.join(__dirname, "version.txt");
const fichierApplique = path.join(__dirname, ".version-appliquee");
const lire = (f) => (fs.existsSync(f) ? fs.readFileSync(f, "utf8").trim() : "");
const version = lire(fichierVersion);
if (version) process.env.NAVIGOAL_VERSION = version.slice(0, 12); // affichée par /api/sante (suivi des mises en ligne)
let nouvelleVersion = false;
if (version && version !== lire(fichierApplique) && (process.env.DATABASE_URL || process.env.NETLIFY_DB_URL)) {
  const outil = (nom) => execFileSync(process.execPath, [path.join("outils", "env.cjs"), path.join("outils", nom)], { stdio: "inherit", timeout: 240000 });
  console.log(`[mise à jour] version ${version}`);
  try { outil("sauvegarde.mjs"); } catch (e) { console.error("[mise à jour] sauvegarde impossible :", e.message); }
  try {
    outil("migrate.mjs");
    outil("seed.mjs");
    fs.writeFileSync(fichierApplique, version + "\n");
    nouvelleVersion = true;
    console.log("[mise à jour] terminée");
    journal(`version ${version} appliquée`);
  } catch (e) {
    console.error("[mise à jour] ÉCHEC des migrations ou des données :", e.message);
  }
}

// Cache des pages de Next.js (serveur/.next/server/route-cache) : créé pendant le fonctionnement, il n'est jamais vidé
// par la mise en ligne et survit aux redémarrages ; il servait alors des pages d'anciennes versions, qui réclament des
// fichiers JavaScript supprimés (écran « Application error »). Il est vidé dès qu'il ne correspond plus à la version.
{
  const dossierCache = path.join(__dirname, "serveur", ".next", "server", "route-cache");
  const marque = path.join(dossierCache, ".version");
  // Vidé aussi une seconde fois, au premier démarrage plus de 2 minutes après le dépôt : entre-temps, d'anciens processus
  // (arrêtés au plus tard 50 s après le dépôt) ont pu y remettre des pages de l'ancienne version.
  const mtime = (f) => { try { return fs.statSync(f).mtimeMs; } catch { return 0; } };
  const depot = mtime(fichierVersion), dejaVide = mtime(marque);
  const pollue = depot && dejaVide && dejaVide - depot < 120000 && Date.now() - depot > 120000;
  if (version && (lire(marque) !== version || pollue)) {
    try {
      fs.rmSync(dossierCache, { recursive: true, force: true });
      fs.mkdirSync(dossierCache, { recursive: true });
      fs.writeFileSync(marque, version + "\n");
      journal(`cache des pages vidé (version ${version})`);
    } catch (e) { journal(`cache des pages : ${e.message}`); }
  }
}

// Connexions WebSocket refusées : le site n'en utilise aucune, et Next.js 14 a une faille connue sur ce point (SSRF).
const http = require("http");
const creerServeur = http.createServer;
http.createServer = function (...args) {
  const srv = creerServeur.apply(this, args);
  srv.prependListener("upgrade", (_req, socket) => socket.destroy());
  srv.once("listening", () => { journal(`prêt en ${((Date.now() - DEMARRE) / 1000).toFixed(1)} s`); garderEveille(); });
  return srv;
};

// Veille (13/12/2026) : le journal des arrêts a montré que l'hébergeur (Passenger) arrête l'application 15 à 90 s après
// la dernière requête (sortie propre, code 0), puis la relance à la visite suivante : 10 s ou plus de démarrage, pendant
// lesquelles les requêtes de la page (scripts, images) s'empilent jusqu'à la page « queue full ». Une requête légère
// vers /robots.txt toutes les 10 s, par l'adresse publique (donc par Passenger), garde un processus prêt.
// Ne touche pas à la base (Neon reste libre de se mettre en veille). VEILLE=0 pour couper.
let veilleLancee = false;
function garderEveille() {
  const site = (process.env.NEXT_PUBLIC_SITE_URL || process.env.APP_URL || "").replace(/\/$/, "");
  if (veilleLancee || !site || process.env.VEILLE === "0" || process.env.NODE_ENV !== "production") return;
  veilleLancee = true;
  const ms = Math.max(5, Number(process.env.VEILLE_SECONDES) || 10) * 1000;
  // Les deux premiers résultats sont notés au journal (statut, durée, serveur qui a répondu), puis chaque échec (5 au plus).
  let notes = 0, echecs = 0;
  setInterval(() => {
    const t = Date.now();
    fetch(`${site}/robots.txt?veille=${t}`, { headers: { "User-Agent": "Navigoal-veille/1.0", "Cache-Control": "no-cache" }, signal: AbortSignal.timeout(8000) })
      .then(async (r) => {
        const corps = await r.text();
        const ok = r.status === 200 && /user-agent/i.test(corps);
        if (notes < 2 || (!ok && echecs++ < 5)) { notes++; journal(`veille : ${r.status} en ${Date.now() - t} ms, ${ok ? "robots.txt reçu" : `réponse inattendue « ${corps.slice(0, 80).replace(/\s+/g, " ")} »`} (via ${r.headers.get("x-cache") ?? r.headers.get("server") ?? "?"})`); }
      })
      .catch((e) => { if (echecs++ < 5) journal(`veille : échec ${e.cause?.code ?? e.name ?? ""} ${e.message}`); });
  }, ms).unref();
  // Attente tenue (31/12/2026) : malgré la requête toutes les 10 s, l'hébergeur arrêtait encore l'application 25 à 30 fois
  // par heure, au bout de 20 à 60 s. Un processus sans requête EN COURS est considéré comme libre, donc arrêtable dès que
  // le serveur partagé manque de place. On garde donc une requête ouverte (45 s, renouvelée toutes les 20 s).
  // Une seule application, un seul processus : aucune charge de calcul ni de base. VEILLE_TENUE=0 pour couper.
  if (process.env.VEILLE_TENUE === "0") return;
  let vues = 0, rates = 0;
  const tenir = () => {
    const t = Date.now();
    fetch(`${site}${TENUE}?cle=${CLE_TENUE}&t=${t}`, { headers: { "User-Agent": "Navigoal-veille/1.0", "Cache-Control": "no-cache" }, signal: AbortSignal.timeout(60000) })
      .then(async (r) => {
        const corps = await r.text(), ok = r.status === 200 && corps.startsWith("tenue");
        if (ok ? vues++ < 1 : rates++ < 3) journal(`attente tenue : ${r.status} en ${Math.round((Date.now() - t) / 1000)} s${ok ? "" : ", réponse inattendue"}`);
      })
      .catch((e) => { if (rates++ < 3) journal(`attente tenue : échec après ${Math.round((Date.now() - t) / 1000)} s ${e.cause?.code ?? e.name ?? ""}`); });
  };
  tenir();
  setInterval(tenir, 20000).unref();
}
// Adresse interne de l'attente tenue : clé dérivée d'un secret du serveur, sans quoi la demande suit son cours normal (404).
const TENUE = "/veille-interne/";
const CLE_TENUE = require("crypto").createHash("sha256").update(`veille:${process.env.DATABASE_URL || process.pid}`).digest("hex").slice(0, 32);
{
  const creer = http.createServer;
  http.createServer = function (...args) {
    const i = args.findIndex((a) => typeof a === "function");
    if (i < 0) return creer.apply(this, args);
    const suite = args[i];
    args[i] = (req, res) => {
      trafic.recues++; trafic.enCours++; trafic.derniere = Date.now();
      res.once("close", () => { trafic.enCours--; });
      if (!(req.url || "").startsWith(`${TENUE}?cle=${CLE_TENUE}`)) return suite(req, res);
      const fin = setTimeout(() => {
        res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "CDN-Cache-Control": "no-store", "X-Robots-Tag": "noindex" });
        res.end("tenue\n");
      }, Math.min(45000, Number(process.env.VEILLE_TENUE_MS) || 45000));
      res.once("close", () => clearTimeout(fin));
    };
    return creer.apply(this, args);
  };
}

// Robots : seuls ceux de Google et de Bing (adresse vérifiée par DNS inverse pour démasquer les imposteurs) et les
// robots de recherche des assistants IA (adresse comparée aux listes publiées) sont admis ; les autres reçoivent une
// réponse 403. Toujours permis : robots.txt et llms.txt (pour qu'ils lisent la consigne), contrôle de santé,
// notifications de paiement (serveurs E-Billing et Stripe). Limite : une page déjà gardée par le cache de l'hébergeur
// (Varnish, 5 min) est servie sans passer par ici.
const dns = require("dns").promises;
const ROBOT = /bot\/|bot;|\bbot\b|robot|crawl|spider|slurp|scrap|facebookexternalhit|facebookcatalog|meta-external|whatsapp|telegram|discord|skype|slack|preview|embedly|python-|python\/|aiohttp|httpx|go-http-client|okhttp|java\/|libwww|httpclient|curl\/|wget|headless|phantomjs|puppeteer|playwright|selenium|ahrefs|semrush|mj12|petalbot|bytespider|gptbot|claude|ccbot|perplexity|amazonbot|applebot|yandex|baidu|duckduck|sogou|seznam|ia_archiver|archive\.org|feedfetcher|validator|monitor|uptime|pingdom|lighthouse/i;
const ADMIS = [
  { ua: /googlebot|google-inspectiontool|googleother|storebot-google|adsbot-google|mediapartners-google|apis-google|feedfetcher-google|google-site-verification|google-read-aloud/i, hotes: /\.(googlebot|google|googleusercontent)\.com$/ },
  { ua: /bingbot|msnbot|bingpreview|adidxbot/i, hotes: /\.search\.msn\.com$/ },
  // Robots de recherche des assistants IA (réponse à une question, avec la source citée), admis depuis novembre 2026.
  // Pas de DNS inverse chez eux : l'adresse est comparée aux listes publiées par chaque société. Les robots
  // d'entraînement (GPTBot, ClaudeBot, CCBot…) ne figurent pas ici et restent refusés par ROBOT.
  { ua: /OAI-SearchBot|ChatGPT-User/i, listes: ["https://openai.com/searchbot.json", "https://openai.com/chatgpt-user.json"] },
  { ua: /PerplexityBot|Perplexity-User/i, listes: ["https://www.perplexity.ai/perplexitybot.json", "https://www.perplexity.ai/perplexity-user.json"] },
  { ua: /Claude-SearchBot|Claude-User/i, listes: ["https://claude.com/crawling/bots.json"] },
];
const LIBRES = /^\/(robots\.txt|llms\.txt|[0-9a-f]{32}\.txt$|api\/sante\/?|api\/paiements\/webhook\/|api\/whatsapp\/webhook\/?)/;

// Listes d'adresses publiées (JSON « prefixes » : ipv4Prefix / ipv6Prefix), relues toutes les 24 h.
const net = require("net");
const plages = new Map(); // url des listes → { liste: net.BlockList | null, le }
async function plagesDe(listes) {
  const cle = listes.join(" ");
  const c = plages.get(cle);
  if (c && Date.now() - c.le < 864e5) return c.liste;
  let liste = null;
  try {
    const bl = new net.BlockList();
    let n = 0;
    for (const url of listes) {
      const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
      if (!r.ok) throw new Error(String(r.status));
      for (const p of (await r.json()).prefixes ?? []) {
        const [adr, lon] = String(p.ipv4Prefix ?? p.ipv6Prefix ?? "").split("/");
        if (!adr) continue;
        bl.addSubnet(adr, Number(lon), p.ipv6Prefix ? "ipv6" : "ipv4");
        n++;
      }
    }
    if (n) liste = bl;
  } catch (e) { console.error("[robots] liste d'adresses illisible :", cle, e.message); }
  plages.set(cle, { liste, le: liste ? Date.now() : Date.now() - 864e5 + 36e5 }); // en cas d'échec, nouvel essai dans 1 h
  return liste;
}
async function ipDansListes(listes, ip) {
  const liste = await plagesDe(listes);
  if (!liste) return true; // liste indisponible : on laisse passer plutôt que de refuser un vrai robot
  try { return liste.check(ip, net.isIPv6(ip) ? "ipv6" : "ipv4"); } catch { return false; }
}
const verifies = new Map(); // ip|famille → { ok, le }
async function ipDe(hotes, ip) {
  const cle = `${hotes.source}|${ip}`;
  const c = verifies.get(cle);
  if (c && Date.now() - c.le < 864e5) return c.ok;
  let ok;
  try {
    const noms = await dns.reverse(ip);
    const nom = noms.find((n) => hotes.test(n));
    ok = !!nom && (await dns.lookup(nom, { all: true })).some((a) => a.address === ip);
  } catch { ok = null; } // DNS indisponible ou adresse sans nom : on laisse passer plutôt que de risquer de refuser Google
  if (ok !== null) { verifies.set(cle, { ok, le: Date.now() }); if (verifies.size > 5000) verifies.delete(verifies.keys().next().value); }
  return ok !== false;
}
// Lectures des robots des assistants IA (bloc « Assistants IA » de /admin/audience) : outils/robots-ia.mjs cumule en
// mémoire et écrit en base chaque minute. Module absent ou en panne : rien n'est compté, rien n'est bloqué.
let robotsIa = null;
const outilRobotsIa = path.join(__dirname, "outils", "robots-ia.mjs");
if (fs.existsSync(outilRobotsIa)) import(require("url").pathToFileURL(outilRobotsIa).href).then((m) => (robotsIa = m)).catch((e) => console.error("[robots IA] module indisponible :", e.message));
const noterRobotIa = (ua, url) => { try { robotsIa?.noterRobot(ua, url); } catch { /* */ } };
async function robotRefuse(req) {
  const ua = String(req.headers["user-agent"] || "");
  if (LIBRES.test(req.url || "")) return false;
  if (!ua) return true; // aucun navigateur n'envoie de requête sans identification
  const famille = ADMIS.find((a) => a.ua.test(ua));
  if (famille) {
    const ip = String(req.headers["x-forwarded-for"] || req.socket.remoteAddress || "").split(",")[0].trim().replace(/^::ffff:/, "");
    const admis = famille.listes ? await ipDansListes(famille.listes, ip) : await ipDe(famille.hotes, ip);
    if (admis && famille.listes) noterRobotIa(ua, req.url || "");
    return !admis;
  }
  return ROBOT.test(ua);
}
{
  const creer = http.createServer;
  http.createServer = function (...args) {
    const i = args.findIndex((a) => typeof a === "function");
    if (i < 0) return creer.apply(this, args);
    const suite = args[i];
    args[i] = (req, res) => {
      robotRefuse(req).then((non) => {
        if (!non) return suite(req, res);
        res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "CDN-Cache-Control": "no-store", "X-Robots-Tag": "noindex" });
        res.end("Robots non autorisés sur navigoal.net.\n");
      }).catch(() => suite(req, res));
    };
    return creer.apply(this, args);
  };
}

// Accès par pays (réglage du back-office) : contrôlé ici, devant Next.js, pour chaque requête, y compris les pages
// pré-générées. Quand le filtre est actif, les pages ne sont plus gardées par le cache de l'hébergeur (sinon une page
// en cache serait servie à un visiteur d'un autre pays sans contrôle).
let acces = null;
const outilAcces = path.join(__dirname, "outils", "acces.mjs");
if (fs.existsSync(outilAcces)) {
  const pret = import(require("url").pathToFileURL(outilAcces).href).then((m) => (acces = m)).catch((e) => console.error("[accès par pays] module indisponible :", e.message));
  const creer = http.createServer;
  http.createServer = function (...args) {
    const i = args.findIndex((a) => typeof a === "function");
    if (i < 0) return creer.apply(this, args);
    const suite = args[i];
    args[i] = (req, res) => {
      pret.then(() => (acces ? acces.controler(req) : null)).then((d) => {
        if (!d || !d.actif) return suite(req, res);
        const poser = res.setHeader.bind(res);
        res.setHeader = (nom, valeur) => poser(nom, String(nom).toLowerCase() === "cdn-cache-control" ? "no-store" : valeur);
        poser("CDN-Cache-Control", "no-store");
        poser("Vary", "Cookie");
        if (d.autorise) return suite(req, res);
        if ((req.url || "").startsWith("/api/")) {
          res.writeHead(403, { "Content-Type": "application/json; charset=utf-8" });
          return res.end(JSON.stringify({ error: { code: "pays_non_autorise", message: "Navigoal n'est pas disponible dans votre pays." } }));
        }
        res.writeHead(302, { Location: "/acces-restreint/", "Cache-Control": "no-store" });
        res.end();
      }).catch((e) => { console.error("[accès par pays]", e.message); suite(req, res); }); // en cas de panne : on laisse passer
    };
    return creer.apply(this, args);
  };
}

// Aspiration du catalogue : un concurrent qui parcourt les fiches en masse. On compte, par adresse et en mémoire,
// les pages du catalogue demandées, et on répond 429 au-delà. Seuils larges à dessein : un lycée entier derrière une
// seule connexion (cas courant au Gabon) doit passer sans gêne, un robot qui enchaîne des centaines de fiches non.
// Ne concerne ni les comptes connectés, ni les robots déjà vérifiés plus haut (Google, Bing, assistants IA),
// ni les images, scripts et API. En cas de doute, on laisse passer : jamais de visiteur bloqué par erreur.
const CATALOGUE = /^\/(etablissements|formations|metiers|villes|bourses|salons|temoignages|ressources|comparateur|navilease\/residences)(\/|$|\?)/;
const PAR_MINUTE = Number(process.env.CATALOGUE_PAR_MINUTE) || 90;
const PAR_HEURE = Number(process.env.CATALOGUE_PAR_HEURE) || 600;
const vues = new Map(); // adresse → { minute, nMinute, heure, nHeure }

function tropDeCatalogue(req) {
  try {
    const url = String(req.url || "");
    if (!CATALOGUE.test(url)) return false;
    if (String(req.headers["cookie"] || "").includes("ng_session=")) return false; // compte connecté
    const ua = String(req.headers["user-agent"] || "");
    if (ADMIS.some((a) => a.ua.test(ua))) return false; // robot admis, déjà vérifié par adresse plus haut
    const ip = String(req.headers["x-forwarded-for"] || req.socket.remoteAddress || "").split(",")[0].trim().replace(/^::ffff:/, "");
    if (!ip) return false;
    const now = Date.now();
    const minute = Math.floor(now / 60000);
    const heure = Math.floor(now / 3600000);
    let e = vues.get(ip);
    if (!e) { e = { minute, nMinute: 0, heure, nHeure: 0 }; vues.set(ip, e); }
    if (e.minute !== minute) { e.minute = minute; e.nMinute = 0; }
    if (e.heure !== heure) { e.heure = heure; e.nHeure = 0; }
    e.nMinute++; e.nHeure++;
    if (vues.size > 20000) for (const [k, v] of vues) if (v.heure !== heure) vues.delete(k); // ménage
    return e.nMinute > PAR_MINUTE || e.nHeure > PAR_HEURE;
  } catch { return false; }
}

{
  const creer = http.createServer;
  http.createServer = function (...args) {
    const i = args.findIndex((a) => typeof a === "function");
    if (i < 0) return creer.apply(this, args);
    const suite = args[i];
    args[i] = (req, res) => {
      if (!tropDeCatalogue(req)) return suite(req, res);
      res.writeHead(429, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "CDN-Cache-Control": "no-store", "Retry-After": "60", "X-Robots-Tag": "noindex" });
      res.end("Trop de pages demandées depuis cette connexion. Patientez une minute.\n");
    };
    return creer.apply(this, args);
  };
}

setTimeout(garderEveille, 30000).unref(); // au cas où l'événement « listening » ne serait pas émis sous Passenger
require("./serveur/server.js"); // le serveur Next.js se place lui-même dans serveur/ (fichiers publics, .next)

// Anciennes versions encore en mémoire : l'hébergeur (Passenger) ne relance pas toujours tous les processus après une
// mise à jour. Un processus resté sur une ancienne version sert alors des pages qui réclament des fichiers JavaScript
// supprimés (écran « Application error »). Deux garde-fous :
// 1. au démarrage d'une nouvelle version, les autres processus de cette application sont arrêtés (Passenger en relance) ;
// 2. chaque processus surveille version.txt et s'arrête de lui-même dès qu'une autre version est déposée.
const arreterAnciens = () => {
  // Processus repérés par leur dossier de travail (celui de l'application), quel que soit leur nom : chez l'hébergeur,
  // les processus Node lancés par Passenger s'appellent « node …/node-loader.js » ou « lsnode », sans le chemin de l'app.
  try {
    const fs2 = require("fs");
    const moi = new Set([process.pid, process.ppid]);
    const vus = [];
    for (const d of fs2.readdirSync("/proc")) {
      const pid = Number(d);
      if (!pid || moi.has(pid)) continue;
      try {
        if (fs2.statSync(`/proc/${d}`).uid !== process.getuid()) continue;
        const cwd = fs2.readlinkSync(`/proc/${d}/cwd`);
        if (cwd !== __dirname && !cwd.startsWith(__dirname + path.sep)) continue;
        const cmd = fs2.readFileSync(`/proc/${d}/cmdline`, "utf8").replace(/\0/g, " ");
        if (!/node|Passenger|lsnode/i.test(cmd) || /outils[\/]/.test(cmd)) continue; // tâches planifiées : jamais arrêtées
        process.kill(pid, "SIGTERM");
        console.log(`[mise à jour] ancien processus ${pid} arrêté (${cmd.slice(0, 80)})`);
        journal(`ancien processus ${pid} arrêté (${cmd.slice(0, 120)})`);
        setTimeout(() => { try { process.kill(pid, 0); process.kill(pid, "SIGKILL"); } catch { /* déjà arrêté */ } }, 10000).unref();
      } catch (e) { vus.push(`${d}:${e.code || e.message}`); }
    }
    journal(`recherche des anciens processus terminée${vus.length ? ` (illisibles : ${vus.slice(0, 15).join(", ")})` : ""}`);
  } catch (e) { console.error("[mise à jour] liste des processus indisponible :", e.message); journal(`liste des processus indisponible : ${e.message}`); }
};
if (nouvelleVersion) setTimeout(arreterAnciens, 5000).unref();
if (version) {
  const surveiller = setInterval(() => {
    const v = lire(fichierVersion);
    if (v && v !== version) {
      console.log(`[mise à jour] version ${v} déposée : arrêt de ce processus (version ${version}), Passenger en relance un neuf`);
      journal(`version ${v} déposée : arrêt de ce processus (version ${version})`);
      clearInterval(surveiller);
      setTimeout(() => process.exit(0), 20000).unref(); // laisse finir l'envoi des fichiers et les requêtes en cours
    }
  }, 30000);
  surveiller.unref();
}

// Cache de l'hébergeur (Varnish LWS) : vidé après une nouvelle version, une fois le serveur prêt.
if (nouvelleVersion) {
  const site = (process.env.NEXT_PUBLIC_SITE_URL || process.env.APP_URL || "").replace(/\/$/, "");
  if (site) setTimeout(() => fetch(`${site}/.*`, { method: "PURGE" }).then((r) => console.log(`[mise à jour] cache purgé (${r.status})`)).catch(() => {}), 15000).unref();
}
