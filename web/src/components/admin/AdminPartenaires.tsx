"use client";
// Partenaires NaviTravel : assurance santé, agence de voyages, guides d'accueil à l'arrivée.
// « Affiché sur le site » seulement une fois l'accord signé ; les guides ne sont jamais nommés publiquement.
import { Handshake, HeartPulse, MapPinned, Plane, Plus, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Alert, Button, Loading, Panel, useToast } from "@/components/app/kit";
import { Field, FormError, Input, Select, Textarea } from "@/components/app/form";
import { api } from "@/lib/api";
import { useAction, useApi } from "@/hooks/useApi";
import { AdminHeader, LoadError, Toggle } from "./shared";

type P = { id?: string; type: "assurance" | "voyage" | "guide"; nom: string; description: string; conditions: string; contact: string; villes: string; site: string; accord: string; actif: boolean; affiche: boolean };
const TYPES: [P["type"], string][] = [["assurance", "Assurance santé"], ["voyage", "Agence de voyages"], ["guide", "Guide d'accueil"]];
const ICONE = { assurance: HeartPulse, voyage: Plane, guide: MapPinned };
const VIDE = (type: P["type"]): P => ({ type, nom: "", description: "", conditions: "", contact: "", villes: type === "guide" ? "Casablanca" : "", site: "", accord: "", actif: true, affiche: false });

export function AdminPartenaires() {
  const toast = useToast();
  const r = useApi<P[]>("/admin/partenaires");
  const [l, setL] = useState<P[] | null>(null);
  const save = useAction();
  useEffect(() => { if (r.data) setL(r.data); }, [r.data]);
  const maj = (i: number, p: Partial<P>) => setL((x) => (x ?? []).map((y, j) => (j === i ? { ...y, ...p } : y)));
  const enregistrer = async () => {
    const res = await save.run(() => api<P[]>("/admin/partenaires", { method: "PUT", body: { partenaires: l } }));
    if (res) { setL(res); toast("Partenaires enregistrés."); }
  };
  const nb = (t: P["type"]) => (l ?? []).filter((p) => p.type === t && p.actif).length;
  return (
    <div className="min-w-0">
      <AdminHeader title="Partenaires NaviTravel" sub="Assurance santé (OGAR, SUNU…), agence de voyages et réseau de guides qui accueillent les étudiants à leur arrivée" />
      {r.error ? <LoadError error={r.error} reload={r.reload} /> : !l ? <Loading /> : (
        <div className="flex max-w-3xl flex-col gap-5">
          <Alert tone="info">Actifs : {nb("assurance")} assureur{nb("assurance") > 1 ? "s" : ""}, {nb("voyage")} agence{nb("voyage") > 1 ? "s" : ""}, {nb("guide")} guide{nb("guide") > 1 ? "s" : ""}. Un partenaire n&apos;apparaît sur la page NaviTravel que si « Affiché sur le site » est coché : ne le cochez qu&apos;une fois l&apos;accord signé. Les guides ne sont jamais nommés au public, seules leurs villes sont indiquées.</Alert>
          {l.map((p, i) => {
            const I = ICONE[p.type];
            return (
              <Panel key={p.id ?? `n${i}`} title={p.nom || "Nouveau partenaire"} icon={I} action={<span className="flex items-center gap-2 text-[13px]"><Toggle on={p.actif} onChange={(v) => maj(i, { actif: v })} label={`Activer ${p.nom || "ce partenaire"}`} />{p.actif ? "Actif" : "Inactif"}</span>}>
                <div className="flex flex-col gap-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Type">{(id) => <Select id={id} value={p.type} onChange={(e) => maj(i, { type: e.target.value as P["type"] })} options={TYPES} />}</Field>
                    <Field label={p.type === "guide" ? "Nom du guide" : "Nom de la société"} required>{(id) => <Input id={id} value={p.nom} onChange={(e) => maj(i, { nom: e.target.value })} maxLength={120} placeholder={p.type === "assurance" ? "OGAR Assurances, SUNU Assurances…" : ""} />}</Field>
                  </div>
                  {p.type !== "guide" && <Field label="Présentation (visible sur le site si affiché)">{(id) => <Textarea id={id} value={p.description} onChange={(e) => maj(i, { description: e.target.value })} className="!min-h-[70px]" maxLength={600} />}</Field>}
                  <Field label={p.type === "assurance" ? "Garanties et prix pour les étudiants" : p.type === "voyage" ? "Conditions (tarifs étudiants, bagages, modification…)" : "Prestations et tarif"}>{(id) => <Textarea id={id} value={p.conditions} onChange={(e) => maj(i, { conditions: e.target.value })} className="!min-h-[70px]" maxLength={800} />}</Field>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Contact (interne)" hint="Téléphone, e-mail : jamais affiché.">{(id) => <Input id={id} value={p.contact} onChange={(e) => maj(i, { contact: e.target.value })} maxLength={200} />}</Field>
                    <Field label={p.type === "guide" ? "Villes couvertes" : "Villes ou pays couverts"} hint="Séparées par des virgules.">{(id) => <Input id={id} value={p.villes} onChange={(e) => maj(i, { villes: e.target.value })} maxLength={300} />}</Field>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Accord" hint="Ex. : convention signée le 15/01/2027.">{(id) => <Input id={id} value={p.accord} onChange={(e) => maj(i, { accord: e.target.value })} maxLength={200} />}</Field>
                    {p.type !== "guide" && <Field label="Site officiel">{(id) => <Input id={id} value={p.site} onChange={(e) => maj(i, { site: e.target.value })} maxLength={200} placeholder="https://…" />}</Field>}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    {p.type !== "guide" ? <span className="flex items-center gap-2 text-[13px]"><Toggle on={p.affiche} onChange={(v) => maj(i, { affiche: v })} label={`Afficher ${p.nom || "ce partenaire"} sur le site`} />Affiché sur le site (accord signé)</span> : <span className="text-[13px] text-ink-mute">Ville{p.villes.includes(",") ? "s" : ""} indiquée{p.villes.includes(",") ? "s" : ""} au public, jamais le nom.</span>}
                    <Button size="sm" variant="quiet" className="!text-[#b8213f]" onClick={() => setL(l.filter((_, j) => j !== i))}><Trash2 size={15} />Retirer</Button>
                  </div>
                </div>
              </Panel>
            );
          })}
          <FormError error={save.error} />
          <div className="flex flex-wrap gap-3">
            {TYPES.map(([t, lib]) => <Button key={t} variant="quiet" onClick={() => setL([...l, VIDE(t)])} disabled={l.length >= 60}><Plus size={15} />{lib}</Button>)}
            <Button loading={save.pending} onClick={enregistrer} icon={Handshake}>Enregistrer</Button>
          </div>
        </div>
      )}
    </div>
  );
}
