"use client";
// Lieux des rendez-vous en présentiel avec un conseiller : le présentiel n'est proposé aux élèves, étudiants et
// parents que si au moins un lieu est actif.
import Link from "@/components/ui/Link";
import { Headset, MapPin, Plus, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Alert, Button, Loading, Panel, useToast } from "@/components/app/kit";
import { Field, FormError, Input, Textarea } from "@/components/app/form";
import { api } from "@/lib/api";
import { useAction, useApi } from "@/hooks/useApi";
import { AdminHeader, LoadError, Toggle } from "./shared";

type Lieu = { id?: string; nom: string; adresse: string; ville: string; horaires: string; consignes: string; actif: boolean };
const VIDE: Lieu = { nom: "", adresse: "", ville: "Libreville", horaires: "Du lundi au vendredi, de 9 h à 17 h", consignes: "", actif: true };

export function AdminLieuxRdv() {
  const toast = useToast();
  const r = useApi<Lieu[]>("/admin/lieux-rendez-vous");
  const [lieux, setLieux] = useState<Lieu[] | null>(null);
  const save = useAction();
  useEffect(() => { if (r.data) setLieux(r.data); }, [r.data]);
  const maj = (i: number, p: Partial<Lieu>) => setLieux((l) => (l ?? []).map((x, j) => (j === i ? { ...x, ...p } : x)));
  // Contrôle avant l'envoi, champ par champ et lieu par lieu (le serveur garde les mêmes règles).
  const [erreurs, setErreurs] = useState<Record<number, Partial<Record<"nom" | "adresse" | "ville", string>>>>({});
  const enregistrer = async () => {
    // Un lieu ajouté puis laissé entièrement vide est ignoré, au lieu de bloquer l'enregistrement.
    const garder = (lieux ?? []).filter((l) => l.id || l.nom.trim() || l.adresse.trim());
    const e: typeof erreurs = {};
    garder.forEach((l, i) => {
      const x: (typeof erreurs)[number] = {};
      if (l.nom.trim().length < 2) x.nom = "Indique le nom du lieu (2 caractères au moins).";
      if (l.adresse.trim().length < 5) x.adresse = "Indique l'adresse (5 caractères au moins).";
      if (l.ville.trim().length < 2) x.ville = "Indique la ville.";
      if (Object.keys(x).length) e[i] = x;
    });
    setLieux(garder); setErreurs(e);
    const premier = Object.keys(e)[0];
    if (premier !== undefined) {
      const i = Number(premier);
      save.setError(`${garder[i].nom.trim() || `Lieu n° ${i + 1}`} : ${Object.values(e[i]).join(" ")}`);
      setTimeout(() => document.getElementById(`lieu-${i}`)?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
      return;
    }
    const res = await save.run(() => api<Lieu[]>("/admin/lieux-rendez-vous", { method: "PUT", body: { lieux: garder } }));
    if (res) { setLieux(res); toast("Lieux enregistrés."); }
  };
  const actifs = (lieux ?? []).filter((l) => l.actif).length;

  return (
    <div className="min-w-0">
      <AdminHeader title="Lieux des rendez-vous" sub="Où les élèves, étudiants et parents peuvent rencontrer un conseiller d'orientation en présentiel" actions={<Link href="/conseiller" className="btn-ghost px-3 py-2 text-[13px]"><Headset size={15} />Demandes de rendez-vous</Link>} />
      {r.error ? <LoadError error={r.error} reload={r.reload} /> : !lieux ? <Loading /> : (
        <div className="flex max-w-3xl flex-col gap-5">
          <Alert tone={actifs ? "success" : "info"}>{actifs ? `Le présentiel est proposé dans le formulaire de rendez-vous (${actifs} lieu${actifs > 1 ? "x" : ""} actif${actifs > 1 ? "s" : ""}). L'adresse est rappelée à l'élève dans la confirmation.` : "Aucun lieu actif : le formulaire de rendez-vous ne propose que la visio, le téléphone et WhatsApp."}</Alert>
          {lieux.map((l, i) => (
            <div key={l.id ?? `n${i}`} id={`lieu-${i}`} className="scroll-mt-24"><Panel title={l.nom || `Nouveau lieu (n° ${i + 1})`} icon={MapPin} action={<span className="flex items-center gap-2 text-[13px]"><Toggle on={l.actif} onChange={(v) => maj(i, { actif: v })} label={`Proposer ${l.nom || "ce lieu"}`} />{l.actif ? "Proposé" : "Masqué"}</span>}>
              <div className="flex flex-col gap-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Nom du lieu" required error={erreurs[i]?.nom}>{(id) => <Input id={id} value={l.nom} onChange={(e) => maj(i, { nom: e.target.value })} placeholder="Bureau OAPS Consulting Group" maxLength={120} />}</Field>
                  <Field label="Ville" required error={erreurs[i]?.ville}>{(id) => <Input id={id} value={l.ville} onChange={(e) => maj(i, { ville: e.target.value })} maxLength={80} />}</Field>
                </div>
                <Field label="Adresse" required error={erreurs[i]?.adresse}>{(id) => <Input id={id} value={l.adresse} onChange={(e) => maj(i, { adresse: e.target.value })} placeholder="Quartier, rue, repère" maxLength={300} />}</Field>
                <Field label="Horaires d'accueil">{(id) => <Input id={id} value={l.horaires} onChange={(e) => maj(i, { horaires: e.target.value })} maxLength={300} />}</Field>
                <Field label="Consignes pour la personne reçue" hint="Ex. : pièce d'identité, étage, se présenter à l'accueil.">{(id) => <Textarea id={id} value={l.consignes} onChange={(e) => maj(i, { consignes: e.target.value })} className="!min-h-[70px]" maxLength={800} />}</Field>
                <div><Button size="sm" variant="quiet" className="!text-[#b8213f]" onClick={() => setLieux(lieux.filter((_, j) => j !== i))}><Trash2 size={15} />Retirer ce lieu</Button></div>
              </div>
            </Panel></div>
          ))}
          <FormError error={save.error} />
          <div className="flex flex-wrap gap-3">
            <Button variant="quiet" onClick={() => setLieux([...lieux, { ...VIDE }])} disabled={lieux.length >= 20}><Plus size={15} />Ajouter un lieu</Button>
            <Button loading={save.pending} onClick={enregistrer}>Enregistrer</Button>
          </div>
        </div>
      )}
    </div>
  );
}
