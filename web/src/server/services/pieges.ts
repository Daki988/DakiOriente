// Détection des pièges anti-copie (voir lib/pieges.ts) : fausse clé d'API utilisée, ou fausse adresse d'export
// appelée. Le site lui-même n'utilise jamais l'une ni l'autre : chaque déclenchement vient de quelqu'un qui a fouillé
// notre code. Alerte e-mail de l'équipe (événement « intrusion », /admin/accompagnement), une fois par jour, par
// piège et par adresse IP (clés `piege:` de la table counters). Ne lève jamais d'erreur.
import { sql } from "drizzle-orm";
import { db } from "../db";
import { ipClient, paysDeIp } from "../lib/geoip";
import { CLE_API_LEURRE, EXPORT_LEURRE } from "@/lib/pieges";
import { alerterEquipe } from "./alertes-equipe";

export type Piege = "cle" | "export";

const CHEMIN_EXPORT = EXPORT_LEURRE.replace(/^\/api/, "");

/** Le piège déclenché par la requête, ou null. `path` : chemin sans le préfixe /api. */
export function piegeDeclenche(req: Request, path: string): Piege | null {
  const sansFin = path.replace(/\/+$/, "");
  if (sansFin === CHEMIN_EXPORT || sansFin.startsWith(CHEMIN_EXPORT + "/") || sansFin.startsWith("/v1/export")) return "export";
  const h = req.headers;
  const q = new URL(req.url).searchParams;
  const valeurs = [h.get("authorization"), h.get("x-api-key"), h.get("api-key"), q.get("key"), q.get("api_key"), q.get("cle"), q.get("token")];
  return valeurs.some((v) => v?.includes(CLE_API_LEURRE)) ? "cle" : null;
}

const LIBELLES: Record<Piege, string> = {
  cle: "la fausse clé d'API cachée dans le code du site a été utilisée",
  export: "la fausse adresse d'export du catalogue a été appelée",
};

/** Enregistre le déclenchement et prévient l'équipe (une fois par jour, par piège et par adresse). */
export async function signalerPiege(piege: Piege, req: Request, path: string, compte?: { id: string; email: string | null; role: string } | null) {
  try {
    const ip = ipClient(req.headers) || "inconnue";
    const pays = paysDeIp(ip);
    const ua = (req.headers.get("user-agent") ?? "").slice(0, 200);
    console.warn(`[piège] ${piege} ${req.method} /api${path} ip=${ip} pays=${pays ?? "?"} ua=${ua}`);
    const jour = new Date().toISOString().slice(0, 10);
    const res = await db.execute<{ value: number }>(sql`insert into counters (key, value) values (${`piege:${piege}:${jour}:${ip}`}, 1)
      on conflict (key) do update set value = counters.value + 1 returning value`);
    if (res.rows[0].value > 1) return false;
    const base = (process.env.APP_URL || "https://navigoal.net").replace(/\/$/, "");
    await alerterEquipe("intrusion", {
      titre: "Piège anti-copie déclenché",
      texte: [
        `Quelqu'un fouille le code de Navigoal : ${LIBELLES[piege]}.`,
        `Requête : ${req.method} /api${path}`,
        `Adresse IP : ${ip}${pays ? ` (${pays})` : ""}`,
        `Navigateur ou outil : ${ua || "non indiqué"}`,
        compte ? `Compte connecté : ${compte.email ?? compte.id} (${compte.role})` : "Aucun compte connecté.",
        "Aucune donnée n'a été renvoyée. Chercher aussi la phrase signature sur Google pour repérer une copie du site.",
      ].join("\n"),
      lien: compte ? `${base}/admin/utilisateurs/${compte.id}/` : `${base}/admin/audience/`,
    });
    return true;
  } catch (e) {
    console.error("signalerPiege", e);
    return false;
  }
}
