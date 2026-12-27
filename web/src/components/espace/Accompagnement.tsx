"use client";
// Frais de dossier (décembre 2026) : un règlement unique par année scolaire couvre la liste de vœux (10 par défaut),
// puis un conseiller Navigoal vérifie le dossier avant tout envoi aux écoles.
// Les packs d'accompagnement ne sont présentés qu'en fin de parcours (frais réglés ou admission obtenue), sans prix :
// ils se discutent en rendez-vous avec un conseiller.
// Élève ou étudiant : pour lui-même ; parent : pour l'enfant choisi (?eleve=).
import Link from "@/components/ui/Link";
import { BadgeCheck, CalendarClock, Check, Crown, FileCheck2, ListChecks, Plane, ShieldCheck, Sparkles, UsersRound } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Alert, Dialog, Empty, Loading, PageHeader, dateFr } from "@/components/app/kit";
import { Select } from "@/components/app/form";
import { PayForm } from "@/components/shared/PayForm";
import { useSession } from "@/components/app/Session";
import { useAction, useApi } from "@/hooks/useApi";
import { api } from "@/lib/api";
import { moyensPour, type Moyen } from "@/lib/paiement";

type Pack = { id: string; nom: string; court: string; inclus: string[] };
type Offre = {
  devise: string; anneeScolaire: string; finAnnee: string;
  fraisDossier: { prix: number; voeux: number; utilises: number };
  couverture: { formule: string | null; nom: string | null; expireLe: string | null };
  paiementEnCours: { formule: string; reference: string | null; montant: number | null } | null;
  dossiersEnAttente: number; packsVisibles: boolean; packs: Pack[];
};
type Child = { child: { id: string; firstName: string; lastName: string } };

const fcfa = (n: number) => `${n.toLocaleString("fr-FR")} F CFA`;
const ICONE: Record<string, typeof FileCheck2> = { normal: ShieldCheck, medium: Plane, premium: Crown };

export function Accompagnement({ asParent = false }: { asParent?: boolean }) {
  const user = useSession();
  const router = useRouter();
  const params = useSearchParams();
  const kids = useApi<Child[]>(asParent ? "/parent/enfants" : null);
  const eleve = asParent ? params.get("eleve") || kids.data?.[0]?.child.id || null : user?.id ?? null;
  const o = useApi<Offre>(eleve ? `/accompagnement${asParent ? `?eleve=${eleve}` : ""}` : null);
  const moyens = useApi<Record<string, Moyen[]>>(o.data ? `/paiements/moyens?devise=${o.data.devise}` : null);
  const [payer, setPayer] = useState(false);
  const act = useAction();

  const titre = "Frais de dossier";
  if (asParent && kids.data && !kids.data.length) return <><PageHeader title={titre} /><Empty icon={UsersRound} title="Liez le compte de votre enfant" text="Vous pourrez ensuite régler ses frais de dossier." action={<Link href="/parent/enfants" className="btn-primary">Lier mon enfant</Link>} /></>;
  if (o.error) return <><PageHeader title={titre} /><Alert tone="error" title="Page indisponible">{o.error.message}</Alert></>;
  if (!o.data) return <><PageHeader title={titre} /><Loading /></>;
  const d = o.data;
  const enfant = kids.data?.find((k) => k.child.id === eleve)?.child;
  // Frais de dossier : mobile money, virement ou espèces en agence (pas de carte).
  const options = moyensPour(moyens.data?.MA, user?.country).filter((m) => m.id !== "carte").map((m) => [m.id, m.label] as [string, string]);
  const tu = !asParent;
  const couvert = !!d.couverture.formule;
  const rdvHref = `${asParent ? "/parent/conseiller" : "/espace/conseiller"}?sujet=packs`;

  const regler = async (moyen: string, telephone?: string) => {
    const r = await act.run(() => api<{ redirectUrl: string | null; active: boolean; reference?: string }>("/accompagnement/commande", { body: { formule: "traitement", moyen, telephone, eleve } }));
    if (!r) return;
    if (r.redirectUrl) { window.location.href = r.redirectUrl; return; }
    if (r.reference) { window.location.href = `/paiement/${r.reference}`; return; }
    setPayer(false); o.reload();
  };

  return (
    <>
      <PageHeader title={titre}
        sub={tu ? "Un seul règlement pour toute ta liste de vœux de l'année : un conseiller Navigoal vérifie ensuite ton dossier avant de l'envoyer aux écoles." : `Un seul règlement pour la liste de vœux de l'année${enfant ? ` de ${enfant.firstName}` : ""} : un conseiller Navigoal vérifie ensuite le dossier avant de l'envoyer aux écoles.`}
        actions={asParent && (kids.data?.length ?? 0) > 1 ? <Select aria-label="Enfant" value={eleve ?? ""} onChange={(e) => router.replace(`/parent/accompagnement?eleve=${e.target.value}`)} options={(kids.data ?? []).map((k) => [k.child.id, `${k.child.firstName} ${k.child.lastName}`] as [string, string])} /> : undefined} />

      {d.dossiersEnAttente > 0 && !couvert && (
        <div className="mb-5"><Alert tone="warn" title={`${d.dossiersEnAttente} vœu${d.dossiersEnAttente > 1 ? "x" : ""} en attente des frais de dossier`}>{tu ? "Ton dossier part en vérification" : "Le dossier part en vérification"} dès que les frais sont reçus.</Alert></div>
      )}
      {d.paiementEnCours?.reference && !couvert && (
        <div className="mb-5"><Alert tone="info" title="Un paiement est en cours" action={<Link href={`/paiement/${d.paiementEnCours.reference}`} className="btn-primary py-2">Déposer ma preuve de paiement</Link>}>Une fois le paiement effectué (mobile money, virement ou espèces en agence), dépose ta preuve sur la page du paiement : l&apos;équipe Navigoal confirme la réception, puis un conseiller vérifie ton dossier.</Alert></div>
      )}

      <section className="card rounded-[22px] p-5 sm:p-6">
        <div className="flex flex-wrap items-start gap-4">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-600"><FileCheck2 size={22} /></span>
          <div className="min-w-[190px] flex-1">
            <b className="block text-lg">Frais de dossier {d.anneeScolaire}</b>
            <span className="text-2xl font-extrabold">{fcfa(d.fraisDossier.prix)}</span>
            <span className="block text-[13px] text-ink-mute">Une seule fois pour l&apos;année scolaire, jusqu&apos;à {d.fraisDossier.voeux} vœux · non remboursables</span>
          </div>
          {couvert
            ? <span className="chip bg-[#e8f8ef] py-2 text-[#0b7a3d]"><BadgeCheck size={14} />Réglés · valables jusqu&apos;au {dateFr(d.couverture.expireLe)}</span>
            : <button type="button" className="btn-primary" onClick={() => { act.setError(null); setPayer(true); }}>Régler les frais de dossier</button>}
        </div>
        <div className="mt-5 grid gap-3 sm:grid-cols-3">
          <div className="rounded-2xl bg-[#f5f7fc] p-4"><ListChecks size={18} className="text-brand-600" /><b className="mt-1 block text-xl">{d.fraisDossier.utilises} / {d.fraisDossier.voeux}</b><span className="text-[13px] text-ink-mute">vœux utilisés cette année</span></div>
          <div className="rounded-2xl bg-[#f5f7fc] p-4"><ShieldCheck size={18} className="text-brand-600" /><b className="mt-1 block">Vérification par un conseiller</b><span className="text-[13px] text-ink-mute">Pièces contrôlées une à une, retour commenté si quelque chose manque</span></div>
          <div className="rounded-2xl bg-[#f5f7fc] p-4"><Check size={18} className="text-brand-600" /><b className="mt-1 block">Envoi aux écoles</b><span className="text-[13px] text-ink-mute">Dossier complet et conforme transmis à chaque école de la liste</span></div>
        </div>
        <ol className="mt-5 flex flex-wrap gap-2 text-[12.5px] font-bold">
          <li className="chip bg-[#fff3bf] text-[#715300]">1 · Vérification</li>
          <li className="chip bg-[#ffe7d4] text-[#9c4100]">2 · Complet, transmis</li>
          <li className="chip bg-[#e8f8ef] text-[#0b7a3d]">3 · Accepté</li>
          <li className="chip bg-[#ffe3e8] text-[#b8213f]">ou refusé par l&apos;école</li>
        </ol>
        <p className="mt-4 text-xs text-ink-mute">Paiement par mobile money (Airtel Money, Moov Money), par virement bancaire ou en espèces en agence, puis preuve de paiement à déposer. Les frais couvrent le travail de vérification : <b>ils ne sont pas remboursables</b>, même en cas de désistement ou de refus d&apos;une école. L&apos;admission reste décidée par chaque école.</p>
      </section>

      {d.packsVisibles && d.packs.length > 0 && (
        <section className="mt-6">
          <h2 className="mb-1 flex items-center gap-2 text-lg font-extrabold"><Sparkles size={18} className="text-[#d07400]" />Aller plus loin : les packs d&apos;accompagnement</h2>
          <p className="mb-4 text-sm text-ink-soft">{tu ? "Pour être suivi jusqu'à ton arrivée" : "Pour un suivi jusqu'à l'arrivée"} : préinscription, voyage, logement. Chaque pack se discute avec un conseiller Navigoal, selon {tu ? "ton projet" : "le projet"}.</p>
          <div className="grid gap-4 md:grid-cols-3">
            {d.packs.map((p) => {
              const I = ICONE[p.id] ?? Sparkles;
              return (
                <article key={p.id} className={`card flex flex-col gap-3 rounded-[22px] p-5 ${p.id === "premium" ? "border-2 border-[#f9c23c]" : ""} ${d.couverture.formule === p.id ? "ring-2 ring-[#0f8a46]" : ""}`}>
                  <div className="flex items-center gap-2.5"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600"><I size={19} /></span><b className="text-[17px] leading-tight">{p.nom}</b></div>
                  <ul className="flex flex-1 flex-col gap-1.5 text-[13.5px]">{p.inclus.map((x) => <li key={x} className="flex gap-2"><Check size={15} className="mt-0.5 shrink-0 text-[#0b7a3d]" />{x}</li>)}</ul>
                  {d.couverture.formule === p.id && <span className="chip justify-center bg-[#e8f8ef] py-2 text-[#0b7a3d]"><BadgeCheck size={14} />Pack actif</span>}
                </article>
              );
            })}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3 rounded-[20px] bg-brand-50 p-4 text-sm">
            <CalendarClock size={20} className="shrink-0 text-brand-600" />
            <span className="flex-1">Un pack {tu ? "t'intéresse ? Prends" : "vous intéresse ? Prenez"} rendez-vous avec un conseiller Navigoal pour en parler, sans frais.</span>
            <Link href={rdvHref} className="btn-primary py-2">Prendre rendez-vous</Link>
          </div>
        </section>
      )}

      <Dialog open={payer} onClose={() => setPayer(false)} title={`Frais de dossier ${d.anneeScolaire}${asParent && enfant ? ` · ${enfant.firstName}` : ""}`}>
        <p className="mb-4 rounded-xl bg-[#fff6e5] px-3.5 py-2.5 text-[13px] text-ink">Les frais de dossier <b>ne sont pas remboursables</b>, même en cas de désistement ou de refus d&apos;une école.</p>
        <PayForm amount={fcfa(d.fraisDossier.prix)} options={options} loading={moyens.loading} pending={act.pending} error={act.error} onPay={regler} cta="Payer" />
      </Dialog>
    </>
  );
}
