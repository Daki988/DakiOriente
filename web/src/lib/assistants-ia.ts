// Assistants IA (décembre 2026) : reconnaissance des visiteurs venus d'un assistant (adresse d'origine ou
// utm_source posé par l'assistant, ex. ChatGPT ajoute utm_source=chatgpt.com) et de leurs robots de lecture.
// Pur : utilisé par la mesure d'audience (serveur), app.js (outils/robots-ia.mjs) et le back-office.

export const ASSISTANTS: Record<string, string> = {
  chatgpt: "ChatGPT", perplexity: "Perplexity", claude: "Claude", gemini: "Gemini", copilot: "Copilot",
  mistral: "Le Chat (Mistral)", deepseek: "DeepSeek", grok: "Grok", metaai: "Meta AI",
};

const HOTES: [RegExp, string][] = [
  [/(^|\.)(chatgpt\.com|chat\.openai\.com|openai\.com)$/, "chatgpt"],
  [/(^|\.)perplexity\.ai$/, "perplexity"],
  [/(^|\.)claude\.ai$/, "claude"],
  [/^gemini\.google\.com$|^bard\.google\.com$/, "gemini"],
  [/(^|\.)copilot\.microsoft\.com$|^copilot\.cloud\.microsoft$/, "copilot"],
  [/^chat\.mistral\.ai$/, "mistral"],
  [/(^|\.)deepseek\.com$/, "deepseek"],
  [/(^|\.)grok\.com$/, "grok"],
  [/(^|\.)meta\.ai$/, "metaai"],
];

/** Assistant correspondant à un nom de domaine ou à un utm_source (« chatgpt.com », « perplexity »…), sinon null. */
export function assistantDe(valeur: string | null | undefined): string | null {
  const v = String(valeur ?? "").toLowerCase().trim().replace(/^www\./, "");
  if (!v) return null;
  if (v in ASSISTANTS) return v;
  return HOTES.find(([r]) => r.test(v))?.[1] ?? null;
}

/** Robots de recherche des assistants admis par app.js : assistant et usage. */
export function robotIa(ua: string): { robot: string; usage: "lecture" | "index" } | null {
  if (/ChatGPT-User/i.test(ua)) return { robot: "chatgpt", usage: "lecture" };
  if (/OAI-SearchBot/i.test(ua)) return { robot: "chatgpt", usage: "index" };
  if (/Perplexity-User/i.test(ua)) return { robot: "perplexity", usage: "lecture" };
  if (/PerplexityBot/i.test(ua)) return { robot: "perplexity", usage: "index" };
  if (/Claude-User/i.test(ua)) return { robot: "claude", usage: "lecture" };
  if (/Claude-SearchBot/i.test(ua)) return { robot: "claude", usage: "index" };
  return null;
}

/** Page HTML du site (ni fichier, ni API, ni ressources de Next) : seules celles-ci sont comptées. */
export function pageComptee(url: string): string | null {
  const p = url.split("?")[0].split("#")[0];
  if (!p.startsWith("/") || p.startsWith("/_next/") || p.startsWith("/api/") || /\.[a-z0-9]{2,5}$/i.test(p)) return null;
  const c = p.length > 1 && !p.endsWith("/") ? `${p}/` : p;
  return c.slice(0, 200);
}
