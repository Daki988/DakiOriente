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
  const enregistrer = async () => {
    const res = await save.run(() => api<Lieu[]>("/admin/lieux-rendez-vous", { method: "PUT", body: { lieux } }));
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
            <Panel key={l.id ?? `n${i}`} title={l.nom || "Nouveau lieu"} icon={MapPin} action={<span className="flex items-center gap-2 text-[13px]"><Toggle on={l.actif} onChange={(v) => maj(i, { actif: v })} label={`Proposer ${l.nom || "ce lieu"}`} />{l.actif ? "Proposé" : "Masqué"}</span>}>
              <div className="flex flex-col gap-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Nom du lieu" required>{(id) => <Input id={id} value={l.nom} onChange={(e) => maj(i, { nom: e.target.value })} placeholder="Bureau OAPS Consulting Group" maxLength={120} />}</Field>
                  <Field label="Ville" required>{(id) => <Input id={id} value={l.ville} onChange={(e) => maj(i, { ville: e.target.value })} maxLength={80} />}</Field>
                </div>
                <Field label="Adresse" required>{(id) => <Input id={id} value={l.adresse} onChange={(e) => maj(i, { adresse: e.target.value })} placeholder="Quartier, rue, repère" maxLength={300} />}</Field>
                <Field label="Horaires d'accueil">{(id) => <Input id={id} value={l.horaires} onChange={(e) => maj(i, { horaires: e.target.value })} maxLength={300} />}</Field>
                <Field label="Consignes pour la personne reçue" hint="Ex. : pièce d'identité, étage, se présenter à l'accueil.">{(id) => <Textarea id={id} value={l.consignes} onChange={(e) => maj(i, { consignes: e.target.value })} className="!min-h-[70px]" maxLength={800} />}</Field>
                <div><Button size="sm" variant="quiet" className="!text-[#b8213f]" onClick={() => setLieux(lieux.filter((_, j) => j !== i))}><Trash2 size={15} />Retirer ce lieu</Button></div>
              </div>
            </Panel>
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
