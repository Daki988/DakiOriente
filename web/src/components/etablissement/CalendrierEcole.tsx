"use client";
// Calendrier des candidatures d'une école (décembre 2026) : dates propres par rentrée, sinon calendrier par défaut
// (année universitaire marocaine). Utilisé par l'école et par l'équipe Navigoal (mode accompagné, ?eid=).
import { CalendarDays } from "lucide-react";
import { useEffect, useState } from "react";
import { Alert, Button, Loading, Panel, useToast } from "@/components/app/kit";
import { FormError } from "@/components/app/form";
import { api } from "@/lib/api";
import { useAction, useApi } from "@/hooks/useApi";
import { dateLongue } from "@/lib/calendrier";

type Fenetre = { rentree: number; ouverture: string; cloture: string; personnalise: boolean };
type Reglages = { etat: Fenetre & { ouvert: boolean }; rentrees: (Fenetre & { defaut: Fenetre })[] };

export function CalendrierEcole({ eid, admin }: { eid: string; admin?: boolean }) {
  const r = useApi<Reglages>(`/ecole/${eid}/calendrier`);
  if (r.error) return <Alert tone="error" title="Erreur">{r.error.message}</Alert>;
  if (!r.data) return <Loading />;
  const { etat, rentrees } = r.data;
  return (
    <Panel title="Calendrier des candidatures" icon={CalendarDays}>
      <div className={`rounded-2xl p-3 text-[13px] ${etat.ouvert ? "bg-[#e9f7ef] text-[#0b7a3d]" : "bg-[#fff4e0] text-[#a55a00]"}`}>
        <b>{etat.ouvert ? `Candidatures ouvertes pour la rentrée ${etat.rentree}` : `Candidatures fermées : ouverture le ${dateLongue(etat.ouverture)}`}</b>
        <span className="block">{etat.ouvert ? `Jusqu'au ${dateLongue(etat.cloture)} inclus.` : `Pour la rentrée ${etat.rentree}, jusqu'au ${dateLongue(etat.cloture)}.`} {etat.personnalise ? (admin ? "Dates propres à l'école." : "Vos dates.") : "Calendrier par défaut de Navigoal (année universitaire marocaine)."}</span>
      </div>
      <p className="text-[13px] text-ink-mute">
        {admin ? "L'école" : "Votre école"} n&apos;a pas les mêmes échéances que les autres ? Fixez ici les dates d&apos;ouverture et de clôture des candidatures. Hors de ces dates, les candidats ne peuvent ni ajouter {admin ? "l'école" : "votre école"} à leur liste de vœux ni envoyer leur dossier ; un dossier déjà envoyé peut toujours être complété.
      </p>
      {rentrees.map((f) => <Rentree key={f.rentree} eid={eid} f={f} onSaved={(d) => r.setData(d)} />)}
    </Panel>
  );
}

function Rentree({ eid, f, onSaved }: { eid: string; f: Fenetre & { defaut: Fenetre }; onSaved: (d: Reglages) => void }) {
  const toast = useToast();
  const save = useAction();
  const [propres, setPropres] = useState(f.personnalise);
  const [ouverture, setOuverture] = useState(f.ouverture);
  const [cloture, setCloture] = useState(f.cloture);
  useEffect(() => { setPropres(f.personnalise); setOuverture(f.ouverture); setCloture(f.cloture); }, [f]);
  const enregistrer = () => save.run(async () => {
    onSaved(await api<Reglages>(`/ecole/${eid}/calendrier`, { method: "PUT", body: propres ? { rentree: f.rentree, ouverture, cloture } : { rentree: f.rentree, defaut: true } }));
    toast(`Calendrier de la rentrée ${f.rentree} enregistré`);
  });
  const nom = `cal-${f.rentree}`;
  return (
    <fieldset className="flex flex-col gap-2 rounded-2xl border border-slate-200 p-3">
      <legend className="px-1 text-sm font-extrabold">Rentrée de septembre {f.rentree}</legend>
      <label className="flex items-start gap-2 text-[13px]"><input type="radio" name={nom} className="mt-0.5 h-4 w-4 accent-brand-600" checked={!propres} onChange={() => setPropres(false)} /><span><b>Calendrier par défaut</b> : du {dateLongue(f.defaut.ouverture)} au {dateLongue(f.defaut.cloture)}</span></label>
      <label className="flex items-start gap-2 text-[13px]"><input type="radio" name={nom} className="mt-0.5 h-4 w-4 accent-brand-600" checked={propres} onChange={() => setPropres(true)} /><b>Dates propres</b></label>
      {propres && (
        <div className="grid gap-2 pl-6 sm:grid-cols-2">
          <label className="text-[13px] font-semibold">Ouverture<input type="date" className="input mt-1 w-full" value={ouverture} onChange={(e) => setOuverture(e.target.value)} /></label>
          <label className="text-[13px] font-semibold">Clôture (incluse)<input type="date" className="input mt-1 w-full" value={cloture} onChange={(e) => setCloture(e.target.value)} /></label>
        </div>
      )}
      <FormError error={save.error} />
      <Button onClick={enregistrer} loading={save.pending} className="self-start">Enregistrer</Button>
    </fieldset>
  );
}
