"use client";
// Accompagnement (décembre 2026) : frais de traitement du dossier et packs Normal, Médium, Premium.
// Élève ou étudiant : pour lui-même ; parent : pour l'enfant choisi (?eleve=).
import Link from "@/components/ui/Link";
import { BadgeCheck, Check, Crown, FileCheck2, Plane, ShieldCheck, Sparkles, UsersRound, X } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Alert, Dialog, Empty, Loading, PageHeader, dateFr } from "@/components/app/kit";
import { Select } from "@/components/app/form";
import { PayForm } from "@/components/shared/PayForm";
import { useSession } from "@/components/app/Session";
import { useAction, useApi } from "@/hooks/useApi";
import { api } from "@/lib/api";
import { moyensPour, type Moyen } from "@/lib/paiement";

type Formule = { id: string; nom: string; court: string; inclus: string[]; prix: number | null; aPayer: number | null; disponible: boolean; actuelle: boolean };
type Offre = { devise: string; validiteJours: number; rdv: { prix: number; dureeMin: number }; formules: Formule[]; couverture: { formule: string | null; expireLe: string | null; regle: number }; paiementEnCours: { formule: string; reference: string | null } | null; dossiersEnAttente: number };
type Child = { child: { id: string; firstName: string; lastName: string } };

const fcfa = (n: number) => `${n.toLocaleString("fr-FR")} F CFA`;
const ICONE: Record<string, typeof FileCheck2> = { traitement: FileCheck2, normal: ShieldCheck, medium: Plane, premium: Crown };

export function Accompagnement({ asParent = false }: { asParent?: boolean }) {
  const user = useSession();
  const router = useRouter();
  const params = useSearchParams();
  const kids = useApi<Child[]>(asParent ? "/parent/enfants" : null);
  const eleve = asParent ? params.get("eleve") || kids.data?.[0]?.child.id || null : user?.id ?? null;
  const o = useApi<Offre>(eleve ? `/accompagnement${asParent ? `?eleve=${eleve}` : ""}` : null);
  const moyens = useApi<Record<string, Moyen[]>>(o.data ? `/paiements/moyens?devise=${o.data.devise}` : null);
  const [choix, setChoix] = useState<Formule | null>(null);
  const act = useAction();

  const titre = asParent ? "Accompagnement de votre enfant" : "Mon accompagnement";
  if (asParent && kids.data && !kids.data.length) return <><PageHeader title={titre} /><Empty icon={UsersRound} title="Liez le compte de votre enfant" text="Vous pourrez ensuite régler ses frais de traitement ou un pack d'accompagnement." action={<Link href="/parent/enfants" className="btn-primary">Lier mon enfant</Link>} /></>;
  if (o.error) return <><PageHeader title={titre} /><Alert tone="error" title="Page indisponible">{o.error.message}</Alert></>;
  if (!o.data) return <><PageHeader title={titre} /><Loading /></>;
  const d = o.data;
  const actuelle = d.formules.find((f) => f.id === d.couverture.formule);
  const enfant = kids.data?.find((k) => k.child.id === eleve)?.child;
  const options = moyensPour(moyens.data?.MA, user?.country).map((m) => [m.id, m.label] as [string, string]);

  const payer = async (moyen: string, telephone?: string) => {
    if (!choix) return;
    const r = await act.run(() => api<{ redirectUrl: string | null; active: boolean }>("/accompagnement/commande", { body: { formule: choix.id, moyen, telephone, eleve } }));
    if (!r) return;
    if (r.redirectUrl) { window.location.href = r.redirectUrl; return; }
    setChoix(null); o.reload();
  };

  return (
    <>
      <PageHeader title={titre} sub="Ton dossier vérifié par l'équipe Navigoal, puis transmis aux écoles. Une formule couvre toutes tes candidatures pendant 12 mois."
        actions={asParent && (kids.data?.length ?? 0) > 1 ? <Select aria-label="Enfant" value={eleve ?? ""} onChange={(e) => router.replace(`/parent/accompagnement?eleve=${e.target.value}`)} options={(kids.data ?? []).map((k) => [k.child.id, `${k.child.firstName} ${k.child.lastName}`] as [string, string])} /> : undefined} />

      {d.dossiersEnAttente > 0 && (
        <div className="mb-5"><Alert tone="warn" title={`${d.dossiersEnAttente} dossier${d.dossiersEnAttente > 1 ? "s" : ""} vérifié${d.dossiersEnAttente > 1 ? "s" : ""}, en attente du règlement`}>{asParent && enfant ? `Les candidatures de ${enfant.firstName} partiront aux écoles` : "Tes candidatures partiront aux écoles"} dès que les frais de traitement ou un pack seront réglés.</Alert></div>
      )}
      {actuelle && (
        <div className="mb-5 flex flex-wrap items-center gap-3 rounded-[20px] border border-[#bfe8cf] bg-[#effbf3] p-4 text-sm">
          <BadgeCheck size={22} className="shrink-0 text-[#0b7a3d]" />
          <span className="flex-1"><b className="block">{actuelle.nom} actif</b><span className="text-ink-soft">Valable jusqu&apos;au {dateFr(d.couverture.expireLe)} · {actuelle.inclus.join(" · ")}</span></span>
        </div>
      )}
      {d.paiementEnCours?.reference && (
        <div className="mb-5"><Alert tone="info" title="Un paiement est en cours" action={<Link href={`/paiement/${d.paiementEnCours.reference}`} className="btn-ghost py-2">Voir le paiement</Link>}>Si tu as payé en espèces, l&apos;équipe Navigoal le valide à réception ; la formule s&apos;active aussitôt.</Alert></div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {d.formules.map((f) => {
          const I = ICONE[f.id] ?? Sparkles;
          const mise = f.id === "premium";
          return (
            <article key={f.id} className={`card flex flex-col gap-3 rounded-[22px] p-5 ${mise ? "border-2 border-[#f9c23c]" : ""} ${f.actuelle ? "ring-2 ring-[#0f8a46]" : ""}`}>
              <div className="flex items-center gap-2.5">
                <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${mise ? "bg-gradient-to-br from-[#ffd34a] to-[#f9a806] text-ink" : "bg-brand-50 text-brand-600"}`}><I size={19} /></span>
                <b className="text-[17px] leading-tight">{f.nom}</b>
              </div>
              <div>
                {f.prix === null ? <b className="text-lg text-ink-mute">Bientôt disponible</b> : <b className="text-2xl">{fcfa(f.prix)}</b>}
                {f.prix !== null && f.disponible && f.aPayer !== null && f.aPayer < f.prix && <span className="block text-[13px] font-bold text-[#0b7a3d]">{fcfa(f.aPayer)} à payer (déjà réglé : {fcfa(d.couverture.regle)})</span>}
                <span className="block text-xs text-ink-mute">Valable 12 mois, toutes candidatures comprises</span>
              </div>
              <ul className="flex flex-1 flex-col gap-1.5 text-[13.5px]">
                {f.inclus.map((x) => <li key={x} className="flex gap-2"><Check size={15} className="mt-0.5 shrink-0 text-[#0b7a3d]" />{x}</li>)}
                {f.id === "traitement" || f.id === "normal" ? <li className="flex gap-2 text-ink-mute"><X size={15} className="mt-0.5 shrink-0" />Rendez-vous conseiller : {fcfa(d.rdv.prix)} la séance</li> : null}
              </ul>
              {f.actuelle ? <span className="chip justify-center bg-[#e8f8ef] py-2 text-[#0b7a3d]"><BadgeCheck size={14} />Ta formule actuelle</span>
                : f.disponible ? <button type="button" onClick={() => { act.setError(null); setChoix(f); }} className={mise ? "btn bg-gradient-to-br from-[#ffd34a] to-[#f9a806] text-ink" : "btn-primary"}>{actuelle ? "Passer à cette formule" : "Choisir"}</button>
                : <span className="chip justify-center bg-[#eef1f8] py-2 text-ink-mute">{f.prix === null ? "Prix à venir" : "Déjà couvert"}</span>}
            </article>
          );
        })}
      </div>
      <p className="mt-4 text-xs text-ink-mute">Paiement par Airtel Money, Moov Money, carte bancaire ou espèces (validées par l&apos;équipe Navigoal). Reçu disponible dans {asParent ? "vos" : "tes"} paiements. L&apos;admission reste décidée par chaque école.</p>

      <Dialog open={!!choix} onClose={() => setChoix(null)} title={choix ? `${choix.nom}${asParent && enfant ? ` pour ${enfant.firstName}` : ""}` : ""}>
        {choix && <PayForm amount={fcfa(choix.aPayer ?? choix.prix ?? 0)} options={options} loading={moyens.loading} pending={act.pending} error={act.error} onPay={payer} cta="Payer" />}
      </Dialog>
    </>
  );
}
