// Paquet de déploiement pour un hébergement cPanel (« Setup Node.js App », Passenger) avec PostgreSQL.
// Usage : cd web && node scripts/package-cpanel.mjs  → ../livraison/navigoal-cpanel-AAAA-MM-JJ.zip
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const web = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const root = path.resolve(web, "..");
const date = new Date().toISOString().slice(0, 10);
const out = path.join(root, "livraison", "navigoal");
const zip = path.join(root, "livraison", `navigoal-cpanel-${date}.zip`);
const run = (cmd, env = {}) => execSync(cmd, { cwd: web, stdio: "inherit", env: { ...process.env, ...env } });
const copy = (a, b) => fs.cpSync(a, b, { recursive: true, filter: (s) => !/\.(meta|DS_Store)$/.test(s) });

console.log("1/4 Build Next.js autonome");
run("npm run build", { BUILD_STANDALONE: "1", NEXT_TELEMETRY_DISABLED: "1" });

// L'index des textes lus par Navi (couche RAG) se construit à partir du HTML pré-rendu : il faut donc
// un premier build pour l'écrire, puis un second pour l'embarquer. Sans ce second build, la livraison
// partirait avec l'index de la version précédente.
console.log("1 bis/4 Index des textes pour Navi, puis rebuild pour l'embarquer");
run("node scripts/index-documents.mjs");
run("npm run build", { BUILD_STANDALONE: "1", NEXT_TELEMETRY_DISABLED: "1" });

console.log("2/4 Scripts de base de données (migrations, données de démarrage)");
fs.rmSync(path.join(root, "livraison"), { recursive: true, force: true });
fs.mkdirSync(path.join(out, "outils"), { recursive: true });
const banner = "import { createRequire as __cr } from 'module'; const require = __cr(import.meta.url);";
for (const s of ["migrate", "seed", "sauvegarde", "restauration", "acces-ecoles", "rappels-offres", "acces", "robots-ia", "navi-stats"])
  run(`npx esbuild scripts/${s}.mts --bundle --platform=node --format=esm --target=node20 --external:pg-native --banner:js="${banner}" --outfile=${path.join(out, "outils", s + ".mjs")} --log-level=warning`);

console.log("3/4 Assemblage");
// Serveur Next.js dans « serveur/ » : le gestionnaire Node.js de cPanel (CloudLinux) refuse une application dont la
// racine contient déjà un dossier node_modules (il y crée son propre lien vers l'environnement virtuel).
const srv = path.join(out, "serveur");
fs.cpSync(path.join(web, ".next", "standalone"), srv, { recursive: true, filter: (s) => !/\.(meta|DS_Store)$/.test(s) && !s.includes(`${path.sep}.data`) && !s.endsWith(`${path.sep}.env`) });
copy(path.join(web, ".next", "static"), path.join(srv, ".next", "static"));
copy(path.join(web, "public"), path.join(srv, "public"));
copy(path.join(web, "drizzle"), path.join(out, "drizzle"));
copy(path.join(root, "data", "referentiels"), path.join(out, "data", "referentiels"));
copy(path.join(root, "data", "geoip"), path.join(out, "data", "geoip")); // base pays-IP (mesure d'audience)
if (fs.existsSync(path.join(root, "data", "archives"))) copy(path.join(root, "data", "archives"), path.join(out, "data", "archives"));
fs.mkdirSync(path.join(out, "stockage"), { recursive: true });
fs.writeFileSync(path.join(out, "stockage", ".htaccess"), "Require all denied\n");
for (const f of ["app.js", ".env.example", "LISEZMOI-DEPLOIEMENT.md"]) fs.copyFileSync(path.join(web, "deploiement", f), path.join(out, f));
// package.json minimal : « type » non défini (server.js et app.js en CommonJS), scripts utiles dans cPanel
fs.writeFileSync(path.join(out, "package.json"), JSON.stringify({
  name: "navigoal", private: true, version: date, main: "app.js",
  scripts: { start: "node app.js", verifier: "node outils/verifier.cjs", migrate: "node outils/env.cjs outils/migrate.mjs", seed: "node outils/env.cjs outils/seed.mjs", sauvegarde: "node outils/env.cjs outils/sauvegarde.mjs", "acces-ecoles": "node outils/env.cjs outils/acces-ecoles.mjs", "rappels-offres": "node outils/env.cjs outils/rappels-offres.mjs", "navi-stats": "node outils/env.cjs outils/navi-stats.mjs" },
  engines: { node: ">=20" },
}, null, 2));
// nodemailer (sans dépendance) pour l'outil de vérification ; le site l'intègre déjà à son code compilé.
// nodemailer et le pilote Neon (sans dépendance d'exécution) pour l'outil de vérification ; le site les intègre déjà.
for (const m of ["nodemailer", "@neondatabase/serverless"])
  if (!fs.existsSync(path.join(srv, "node_modules", m))) copy(path.join(web, "node_modules", m), path.join(srv, "node_modules", m));
for (const f of ["env.cjs", "verifier.cjs"]) fs.copyFileSync(path.join(web, "deploiement", f), path.join(out, "outils", f));
// Identifiant de version : app.js applique migrations et données une fois par version, au démarrage.
fs.writeFileSync(path.join(out, "version.txt"), `${process.env.VERSION_PAQUET || process.env.GITHUB_SHA || new Date().toISOString()}\n`);

// Modules inutiles en production : sharp (images servies en variantes préparées, voir image-loader.js) et typescript.
for (const m of ["@img", "sharp", "typescript"]) fs.rmSync(path.join(srv, "node_modules", m), { recursive: true, force: true });

console.log("4/4 Archive ZIP");
execSync(`cd "${path.join(root, "livraison")}" && zip -qr -9 "${zip}" navigoal`, { stdio: "inherit" });
console.log(`Paquet prêt : ${zip} (${(fs.statSync(zip).size / 1e6).toFixed(1)} Mo)`);
