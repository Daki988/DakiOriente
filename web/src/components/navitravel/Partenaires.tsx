"use client";
// Partenaires NaviTravel affichés au public (assureurs, agences) et villes où un guide accueille les étudiants.
// Rien n'apparaît tant que l'équipe n'a activé et affiché aucun partenaire.
import { ExternalLink, HeartPulse, MapPinned, Plane } from "lucide-react";
import { useEffect, useState } from "react";

type Pub = { nom: string; description: string; conditions: string; site: string };
type Donnees = { assurances: Pub[]; agences: Pub[]; villesAccueil: string[] };

export function PartenairesNaviTravel({ couleur }: { couleur: string }) {
  const [d, setD] = useState<Donnees | null>(null);
  useEffect(() => { fetch("/api/navitravel/partenaires/").then((r) => (r.ok ? r.json() : null)).then(setD).catch(() => null); }, []);
  if (!d || (!d.assurances.length && !d.agences.length && !d.villesAccueil.length)) return null;
  const carte = (p: Pub, I: typeof Plane, type: string) => (
    <div key={p.nom} className="card flex flex-col gap-2 rounded-2xl p-5">
      <span className="flex items-center gap-2 text-xs font-bold uppercase" style={{ color: couleur }}><I size={15} />{type}</span>
      <b className="text-lg">{p.nom}</b>
      {p.description && <p className="text-[14.5px] text-ink-soft">{p.description}</p>}
      {p.conditions && <p className="text-[13.5px] text-ink-mute">{p.conditions}</p>}
      {p.site && <a href={p.site} target="_blank" rel="noopener" className="inline-flex items-center gap-1 text-[13px] font-bold" style={{ color: couleur }}>Site officiel<ExternalLink size={13} /></a>}
    </div>
  );
  return (
    <section id="partenaires" className="container mt-16 flex scroll-mt-32 flex-col gap-6">
      <div className="text-center"><span className="eyebrow" style={{ color: couleur }}>Nos partenaires</span><h2 className="h-section mt-2">Des professionnels de confiance</h2></div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {d.assurances.map((p) => carte(p, HeartPulse, "Assurance santé"))}
        {d.agences.map((p) => carte(p, Plane, "Agence de voyages"))}
        {d.villesAccueil.length > 0 && (
          <div className="card flex flex-col gap-2 rounded-2xl p-5">
            <span className="flex items-center gap-2 text-xs font-bold uppercase" style={{ color: couleur }}><MapPinned size={15} />Accueil à l&apos;arrivée</span>
            <b className="text-lg">Un guide t&apos;attend</b>
            <p className="text-[14.5px] text-ink-soft">Notre réseau de guides accueille les étudiants à leur arrivée à {d.villesAccueil.join(", ")} : aéroport, trajet jusqu&apos;au logement, carte SIM et banque.</p>
          </div>
        )}
      </div>
    </section>
  );
}
