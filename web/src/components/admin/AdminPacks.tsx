"use client";
// Frais de dossier et packs (décembre 2026) : montant des frais de dossier (une fois par année scolaire),
// nombre de vœux qu'ils couvrent, prix du rendez-vous conseiller. Les packs n'ont pas de prix public :
// ils se discutent en rendez-vous et s'activent dans le dossier de l'élève avec le montant convenu.
import Link from "@/components/ui/Link";
import { Gem, ListChecks } from "lucide-react";
import { useEffect, useState } from "react";
import { Alert, Button, Loading, Panel, StatusBadge, dateFr, useToast } from "@/components/app/kit";
import { Field, FormError, Input, Select } from "@/components/app/form";
import { api } from "@/lib/api";
import { useAction, useApi } from "@/hooks/useApi";
import { AdminHeader, LoadError } from "./shared";

type Tarifs = { devise: string; traitement: number; voeux: number; rdv: { prix: number; dureeMin: number } };
type Ligne = { a: { id: string; formule: string; montant: number; prix: number; statut: string; paymentReference: string | null; activeLe: string | null; expireLe: string | null; createdAt: string }; e: { id: string; firstName: string; lastName: string; country: string | null; email: string | null; phone: string | null } };
const NOM: Record<string, string> = { traitement: "Frais de dossier", normal: "Pack Normal", medium: "Pack Médium", premium: "Pack Premium" };
const num = (v: string) => (v.trim() === "" ? null : Number(v.replace(/\D/g, "")));

export function AdminPacks() {
  const toast = useToast();
  const t = useApi<Tarifs>("/admin/accompagnement/tarifs");
  const [statut, setStatut] = useState("");
  const l = useApi<Ligne[]>(`/admin/accompagnement/souscriptions${statut ? `?statut=${statut}` : ""}`);
  const [f, setF] = useState<Record<string, string> | null>(null);
  const save = useAction();
  useEffect(() => { if (t.data) setF({ traitement: String(t.data.traitement), voeux: String(t.data.voeux), rdv: String(t.data.rdv.prix), duree: String(t.data.rdv.dureeMin) }); }, [t.data]);
  const enregistrer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!f) return;
    const r = await save.run(() => api<Tarifs>("/admin/accompagnement/tarifs", { method: "PUT", body: { traitement: num(f.traitement) ?? 0, voeux: num(f.voeux) ?? 10, rdv: { prix: num(f.rdv) ?? 0, dureeMin: num(f.duree) ?? 45 } } }));
    if (r) { toast("Tarifs enregistrés : ils s'appliquent aux prochaines commandes."); t.reload(); }
  };
  const champ = (k: string, label: string, hint?: string) => <Field label={label} hint={hint}>{(id) => <Input id={id} inputMode="numeric" value={f?.[k] ?? ""} onChange={(e) => setF((x) => ({ ...(x ?? {}), [k]: e.target.value.replace(/\D/g, "") }))} />}</Field>;
  const actifs = (l.data ?? []).filter((x) => x.a.statut === "actif");
  const encaisse = actifs.reduce((s, x) => s + x.a.montant, 0);

  return (
    <div className="min-w-0">
      <AdminHeader title="Frais de dossier et packs" sub="Frais de dossier réglés avant la vérification (une fois par année scolaire, pour la liste de vœux), rendez-vous conseiller (F CFA) et formules souscrites." />
      <div className="grid items-start gap-5 xl:grid-cols-[420px_1fr] [&>*]:min-w-0">
        <Panel title="Tarifs" icon={Gem}>
          {t.error ? <LoadError error={t.error} reload={t.reload} /> : !f ? <Loading /> : (
            <form onSubmit={enregistrer} className="flex flex-col gap-4">
              {champ("traitement", "Frais de dossier", "Réglés une fois par année scolaire (1er septembre - 31 août), avant la vérification par un conseiller. Non remboursables. Si vous changez le montant, les CGU et la page Parents (25 000 F CFA) sont à mettre à jour.")}
              {champ("voeux", "Nombre de vœux couverts", "Formations que l'élève peut mettre dans sa liste de vœux sur l'année (10 par défaut).")}
              <div className="grid gap-4 sm:grid-cols-2">{champ("rdv", "Rendez-vous conseiller", "Sans frais avec un pack Médium ou Premium, et pour parler des packs.")}{champ("duree", "Durée (minutes)")}</div>
              <Alert tone="info">Les packs (Normal, Médium, Premium) n&apos;ont pas de prix affiché : la famille prend rendez-vous avec un conseiller, puis vous activez le pack dans le dossier de l&apos;élève (Utilisateurs) avec le montant convenu. Ils ne sont présentés qu&apos;en fin de parcours : frais de dossier réglés ou admission obtenue.</Alert>
              <FormError error={save.error} />
              <Button loading={save.pending}>Enregistrer les tarifs</Button>
            </form>
          )}
        </Panel>
        <Panel title="Formules souscrites" icon={ListChecks} action={<Select aria-label="Statut" value={statut} onChange={(e) => setStatut(e.target.value)} options={[["", "Toutes"], ["actif", "Actives"], ["en_attente", "Paiement en attente"], ["annule", "Annulées"]]} />}>
          {l.error ? <LoadError error={l.error} reload={l.reload} /> : !l.data ? <Loading /> : !l.data.length ? <p className="text-sm text-ink-mute">Aucune formule souscrite pour l&apos;instant.</p> : (
            <>
              {!statut && <p className="text-sm text-ink-mute">{actifs.length} formule{actifs.length > 1 ? "s" : ""} active{actifs.length > 1 ? "s" : ""} · {encaisse.toLocaleString("fr-FR")} F CFA réglés</p>}
              <ul className="flex flex-col divide-y divide-[#eef1f8]">
                {l.data.map(({ a, e }) => (
                  <li key={a.id} className="flex flex-col gap-1 py-2.5 sm:flex-row sm:items-center sm:justify-between">
                    <span className="min-w-0"><Link href={`/admin/utilisateurs/${e.id}`} className="font-bold text-brand-700">{e.firstName} {e.lastName}</Link> <span className="text-xs text-ink-mute">{e.country ?? ""}</span><span className="block text-xs text-ink-mute">{NOM[a.formule] ?? a.formule} · {a.montant.toLocaleString("fr-FR")} F CFA{a.montant !== a.prix ? ` (prix ${a.prix.toLocaleString("fr-FR")})` : ""} · {dateFr(a.createdAt)}{a.expireLe ? ` · jusqu'au ${dateFr(a.expireLe)}` : ""}{a.paymentReference ? ` · ${a.paymentReference}` : ""}</span></span>
                    <StatusBadge status={a.statut} />
                  </li>
                ))}
              </ul>
            </>
          )}
        </Panel>
      </div>
    </div>
  );
}
