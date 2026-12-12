"use client";
// Ajout d'une formation à la liste de vœux (décembre 2026) : on crée le vœu puis on revient à la liste ; le dossier
// se complète une seule fois pour tous les vœux sur /espace/dossier. Anciens liens « ?id= » : vers le dossier.
import Link from "@/components/ui/Link";
import { FileText } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Empty, Loading } from "@/components/app/kit";
import { api } from "@/lib/api";
import type { Program } from "./types";

export function NewApplication() {
  const router = useRouter();
  const params = useSearchParams();
  const [erreur, setErreur] = useState<string | null>(null);
  const [choix, setChoix] = useState<Program[] | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const ajouter = async (pid: string) => {
    setEnvoi(true);
    try {
      const a = await api<{ id: string }>("/candidatures", { body: { programId: pid } });
      router.replace(`/espace/candidatures?ajoute=${a.id}`);
    } catch (e) { setErreur(e instanceof Error ? e.message : "Impossible d'ajouter cette formation."); setEnvoi(false); }
  };

  useEffect(() => {
    const id = params.get("id");
    if (id) {
      // Pièces à compléter : dans le dossier unique ; vœu déjà envoyé : son suivi.
      api<{ application: { status: string; transmiseLe?: string | null } }>(`/candidatures/${id}`)
        .then((d) => router.replace(["brouillon", "piece_demandee"].includes(d.application.status) ? "/espace/dossier" : `/espace/candidatures/${id}`))
        .catch(() => router.replace("/espace/candidatures"));
      return;
    }
    const etab = params.get("etab"), formation = params.get("formation"), program = params.get("programme");
    if (!etab && !program) { setErreur("Choisis d'abord une formation dans le catalogue."); return; }
    (async () => {
      let pid = program;
      if (!pid) {
        const list = await api<Program[]>(`/etablissements/${etab}/formations`);
        // Sans formation précise (page d'une école) : l'élève choisit, on n'ajoute jamais une formation au hasard.
        if (!formation && list.length > 1) { setChoix(list); return; }
        const p = list.find((x) => x.formationId === formation) ?? (formation ? undefined : list[0]);
        if (!p) { setErreur(list.length ? "Cette formation n'est pas ouverte aux candidatures en ligne dans cet établissement." : "Cet établissement n'a pas encore de formation ouverte aux candidatures en ligne."); return; }
        pid = p.id;
      }
      await ajouter(pid);
    })().catch((e) => setErreur(e instanceof Error ? e.message : "Impossible d'ajouter cette formation."));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (erreur) return <Empty icon={FileText} title="Impossible d'ajouter ce vœu" text={erreur} action={<span className="flex flex-wrap justify-center gap-2"><Link href="/espace/candidatures" className="btn-primary">Ma liste de vœux</Link><Link href="/formations" className="btn-ghost">Explorer les formations</Link></span>} />;
  if (choix && !envoi) return (
    <section className="card flex flex-col gap-3 p-5 sm:p-6">
      <h2 className="text-lg font-extrabold">Quelle formation ajouter à ta liste de vœux ?</h2>
      <ul className="flex flex-col gap-2">
        {choix.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-3">
            <span className="flex flex-col"><b className="text-sm">{p.title}</b>{(p.level || p.durationYears) && <span className="text-xs text-ink-mute">{[p.level, p.durationYears ? `${p.durationYears} an${p.durationYears > 1 ? "s" : ""}` : null].filter(Boolean).join(" · ")}</span>}</span>
            <button type="button" className="btn-primary px-3.5 py-2 text-[13px]" onClick={() => ajouter(p.id)}>Ajouter à ma liste de vœux</button>
          </li>
        ))}
      </ul>
    </section>
  );
  return <Loading label="Ajout à ta liste de vœux…" />;
}
