"use client";
import { motion } from "framer-motion";
import { Check, X } from "lucide-react";

/**
 * Suivi visuel d'une candidature (décembre 2026) : brouillon → vérification par l'équipe Navigoal (pièces, frais de
 * traitement) → transmission à l'école → étude par l'école → décision.
 */
export const APP_STEPS = ["Brouillon", "Vérification Navigoal", "Transmise à l'école", "Étude par l'école", "Décision"];
const N = APP_STEPS.length;
const INDEX: Record<string, number> = { brouillon: 0, verification_navigoal: 1, paiement_requis: 1, soumise: 3, paiement_confirme: 3, en_verification: 3, complet: 3, en_traitement: 3, liste_attente: 4, acceptee: 5, refusee: 5, desistee: 5 };

export const appStep = (status: string, transmise = true) => (status === "piece_demandee" ? (transmise ? 3 : 1) : INDEX[status] ?? 0);

export function AppProgress({ status, transmise = true, compact = false }: { status: string; transmise?: boolean; fee?: boolean; compact?: boolean }) {
  const cur = appStep(status, transmise);
  const bad = status === "refusee" || status === "desistee";
  const warn = status === "piece_demandee" || status === "paiement_requis";
  const labels = APP_STEPS.map((t, i) => (i === N - 1 ? (status === "acceptee" ? "Acceptée" : status === "refusee" ? "Refusée" : status === "desistee" ? "Désistement" : status === "liste_attente" ? "Liste d'attente" : t)
    : i === cur && status === "piece_demandee" ? (transmise ? "Pièce demandée" : "Pièces à corriger") : i === cur && status === "paiement_requis" ? "Paiement attendu" : t));
  const bord = `${50 / N}%`;
  return (
    <ol className="relative grid grid-cols-5" aria-label={`Avancement : ${labels[Math.min(cur, N - 1)]}`}>
      <span className={`absolute ${compact ? "top-[7px]" : "top-[11px]"} h-[2px] bg-[#e8edfa]`} style={{ left: bord, right: bord }} aria-hidden />
      <motion.span className={`absolute ${compact ? "top-[7px]" : "top-[11px]"} h-[2px] ${bad && status === "refusee" ? "bg-[#d42a50]" : "bg-brand-600"}`} style={{ left: bord }} aria-hidden initial={{ width: 0 }} animate={{ width: `${(Math.min(cur, N - 1) / (N - 1)) * (100 - 100 / N)}%` }} transition={{ duration: 0.9, ease: "easeOut" }} />
      {labels.map((t, i) => {
        const done = i < cur, on = i === cur && cur < N;
        const last = i === N - 1 && cur === N;
        const cls = last ? (status === "acceptee" ? "bg-[#0f8a46] text-white" : "bg-[#d42a50] text-white")
          : done ? "bg-brand-600 text-white" : on ? (warn ? "bg-sun-400 ring-4 ring-sun-100" : "bg-white ring-[3px] ring-brand-600") : "border-2 border-[#dbe3f7] bg-white";
        return (
          <li key={i} className="relative flex flex-col items-center gap-1 text-center" aria-current={on ? "step" : undefined}>
            <span className={`flex items-center justify-center rounded-full ${compact ? "h-4 w-4" : "h-6 w-6"} ${cls}`}>
              {(done || (last && status === "acceptee")) && <Check size={compact ? 10 : 13} strokeWidth={3} />}{last && status !== "acceptee" && <X size={compact ? 10 : 13} strokeWidth={3} />}
            </span>
            <span lang="fr" className={`w-full hyphens-auto px-0.5 leading-tight [overflow-wrap:anywhere] ${compact ? "text-[9.5px] sm:text-[10.5px]" : "text-[10.5px] sm:text-xs"} font-bold ${done || on || last ? (on ? "text-brand-700" : "text-ink-soft") : "text-ink-mute"}`}>{t}</span>
          </li>
        );
      })}
    </ol>
  );
}
