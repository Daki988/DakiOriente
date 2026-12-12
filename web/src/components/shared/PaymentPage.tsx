"use client";
import Link from "@/components/ui/Link";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { Banknote, CheckCircle2, CreditCard, Download, Lock, RefreshCw, ShieldCheck, Smartphone, XCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Brand } from "@/components/ui/Brand";
import { Alert, Button, Loading, dateFr, money } from "@/components/app/kit";
import { FileDrop, FormError } from "@/components/app/form";
import { api, apiUrl } from "@/lib/api";
import { Prix } from "@/components/ui/Devise";
import { useSession } from "@/components/app/Session";
import { useAction, useApi } from "@/hooks/useApi";
import { useMontant } from "@/components/ui/Devise";

type P = { simulation?: boolean; especes?: { instructions: string; delaiJours: number }; reference: string; kind: string; amount: number; currency: string; method: string; status: string; escrow: string; provider: string; applicationId: string | null; bookingId: string | null; payerId: string; meta: { description?: string; escrow?: boolean; telephone?: string; expireLe?: string; lienPaiement?: string; preuve?: { documentId: string; nom: string; le: string } }; paidAt: string | null; createdAt: string };
const LIBELLES: Record<string, string> = { airtel_money: "Airtel Money", moov_money: "Moov Money", carte: "Carte bancaire", especes: "Espèces en agence", mobile_money_afrique: "Mobile money", mobile_money: "Mobile money (transfert)", virement: "Virement bancaire" };
const MANUELS = ["especes", "virement", "mobile_money"];

/** Page de paiement : bac à sable (confirmation simulée) ou retour de l'agrégateur, puis reçu (maquette 25). */
export function PaymentPage({ reference }: { reference: string }) {
  const { m, eq } = useMontant();
  const router = useRouter();
  const p = useApi<P>(`/paiements/${reference}`);
  const a = useAction();
  const relance = useAction();
  const retour = useSearchParams().get("retour");
  // Retour d'un agrégateur réel : le statut est revérifié toutes les 5 s tant qu'il est en attente.
  useEffect(() => {
    if (p.data?.status !== "en_attente" || p.data.provider === "sandbox" || p.data.provider === "especes") return;
    const t = setInterval(p.reload, 5000);
    return () => clearInterval(t);
  }, [p.data, p.reload]);
  const label = p.data ? LIBELLES[p.data.method] ?? p.data.method : "";
  const relancer = () => relance.run(async () => { await api(`/paiements/${reference}/relancer`, { body: {} }); });
  const session = useSession();
  // Frais de dossier réglés par l'étudiant : retour à l'étape « Confirmation » de sa candidature ; par le parent : à son espace.
  const back = p.data?.kind === "accompagnement" ? (session?.role === "parent" ? "/parent/accompagnement" : "/espace/candidatures") : p.data?.applicationId ? (session?.role === "parent" ? "/parent" : `/espace/candidatures/${p.data.applicationId}`) : p.data?.bookingId ? `/navilease/reservations/${p.data.bookingId}` : "/";
  const confirm = (ok: boolean) => a.run(async () => { await api(`/paiements/${reference}/simulation`, { body: { succes: ok } }); await p.reload(); });

  return (
    <div className="min-h-screen bg-[#f6f8fe]">
      <header className="border-b border-slate-200/70 bg-white"><div className="container flex h-[72px] items-center justify-between gap-4"><Brand /><span className="hidden items-center gap-2 text-sm font-bold text-[#0b7a3d] sm:flex"><Lock size={16} />Paiement sécurisé · chiffrement TLS</span><button onClick={() => router.push(back)} className="text-sm font-bold text-ink-mute">Revenir</button></div></header>
      <main className="container flex justify-center py-10">
        {p.error ? <Alert tone="error" title="Paiement introuvable">{p.error.message}</Alert> : !p.data ? <Loading /> : p.data.status === "reussi" ? (
          <motion.div initial={{ scale: 0.96, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="card flex w-full max-w-md flex-col items-center gap-5 rounded-3xl p-8 text-center">
            <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 220, damping: 12 }} className="flex h-20 w-20 items-center justify-center rounded-full bg-[#e8f8ef] text-[#0b7a3d]"><CheckCircle2 size={42} /></motion.span>
            <div><h1 className="text-[28px] font-extrabold">Paiement réussi !</h1><p className="text-sm text-ink-mute">{p.data.meta.escrow ? "Les fonds sont conservés en séquestre Navilease jusqu'à ton entrée dans les lieux." : "Ton paiement est confirmé ; le reçu est aussi envoyé par e-mail."}</p></div>
            <div className="flex w-full flex-col gap-2 rounded-2xl bg-[#f6f8fe] p-4 text-left text-[13px]">
              {[["Reçu n°", p.data.reference], ["Objet", p.data.meta.description ?? p.data.kind], ["Montant", m(p.data.amount, p.data.currency)], ["Moyen", label ?? ""], ["Date", dateFr(p.data.paidAt, true)]].map(([k, v]) => <div key={k} className="flex justify-between gap-4"><span className="text-ink-mute">{k}</span><b className="text-right">{v}</b></div>)}
            </div>
            <a href={apiUrl(p.data.kind === "loyer" ? `/quittances/${p.data.reference}.pdf` : `/paiements/${reference}/recu.pdf`)} target="_blank" className="btn-primary w-full"><Download size={17} />Télécharger le {p.data.kind === "loyer" ? "quittance" : "reçu"} PDF</a>
            <Link href={back} className="btn-ghost w-full">{p.data.applicationId ? "Voir ma candidature" : p.data.bookingId ? "Voir ma réservation" : "Retour"}</Link>
          </motion.div>
        ) : (
          <div className="grid w-full max-w-4xl items-start gap-6 md:grid-cols-[1fr_360px]">
            <div className="flex flex-col gap-4">
              <div><span className="chip bg-brand-50 text-brand-700">{p.data.reference}</span><h1 className="mt-2 text-[30px] font-extrabold tracking-tight">Finaliser le paiement</h1><p className="text-ink-mute">{p.data.meta.description}</p></div>
              {p.data.status === "echoue" && <Alert tone="error" title="Le paiement n'a pas abouti">Aucun montant n&apos;a été débité. Tu peux relancer le paiement depuis ta candidature ou ta réservation.</Alert>}
              {p.data.status === "en_attente" && p.data.provider === "sandbox" && !p.data.simulation ? (
                <div className="card flex flex-col gap-3 rounded-3xl p-6">
                  <div className="flex items-center gap-3"><span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-sun-100 text-[#a55a00]"><Smartphone size={22} /></span><span><b className="block">{label}</b><span className="text-[13px] text-ink-mute">Paiement enregistré, en attente de validation.</span></span></div>
                  <Alert tone="info" title="Validation par l'équipe Navigoal">Le paiement en ligne n&apos;est pas encore activé : l&apos;équipe Navigoal vous indique comment régler (virement, mobile money) puis confirme la réception. Vous êtes prévenu par e-mail.</Alert>
                  {MANUELS.includes(p.data.method) && session?.id === p.data.payerId && <Preuve reference={reference} preuve={p.data.meta.preuve} onDone={p.reload} />}
                </div>
              ) : p.data.status === "en_attente" && p.data.provider === "sandbox" ? (
                <div className="card flex flex-col gap-4 rounded-3xl p-6">
                  <div className="flex items-center gap-3"><span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-sun-100 text-[#a55a00]"><Smartphone size={22} /></span><span><b className="block">{label}</b><span className="text-[13px] text-ink-mute">{p.data.method === "especes" ? "Paiement au bureau, confirmé ensuite par l'équipe Navigoal." : p.data.method === "virement" ? "Virement sur le compte du cabinet, confirmé à réception par l'équipe Navigoal." : p.data.method === "carte" ? "Paiement par carte sur la page sécurisée." : "Une demande de confirmation est envoyée sur ton téléphone."}</span></span></div>
                  {MANUELS.includes(p.data.method) && session?.id === p.data.payerId && <Preuve reference={reference} preuve={p.data.meta.preuve} onDone={p.reload} />}
                  <Alert tone="warn" title="Mode recette">Les paiements sont simulés tant que le compte de l&apos;agrégateur n&apos;est pas activé : confirme ou refuse la transaction ci-dessous.</Alert>
                  <div className="flex flex-col gap-2 sm:flex-row"><Button className="flex-1" loading={a.pending} onClick={() => confirm(true)}><ShieldCheck size={17} />Confirmer le paiement</Button><Button variant="ghost" className="flex-1" disabled={a.pending} onClick={() => confirm(false)}><XCircle size={17} />Refuser</Button></div>
                  {a.error && <p className="text-sm font-semibold text-[#b8213f]">{a.error}</p>}
                </div>
              ) : p.data.status === "en_attente" && p.data.provider === "especes" ? (
                <div className="card flex flex-col gap-4 rounded-3xl p-6">
                  <div className="flex items-center gap-3"><span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#e8f8ef] text-[#0b7a3d]"><Banknote size={22} /></span><span><b className="block">{p.data.method === "virement" ? "Paiement par virement bancaire" : p.data.method === "mobile_money" ? "Paiement par mobile money (transfert)" : "Paiement en espèces en agence"}</b><span className="text-[13px] text-ink-mute">À régler{p.data.meta.expireLe ? ` avant le ${dateFr(p.data.meta.expireLe)}` : ""}, puis validé par l&apos;équipe Navigoal.</span></span></div>
                  <div className="rounded-2xl border-2 border-dashed border-brand-200 bg-brand-50 p-4 text-center"><span className="block text-xs font-bold uppercase text-ink-mute">{p.data.method === "virement" ? "Référence à indiquer dans le libellé du virement" : p.data.method === "mobile_money" ? "Référence à indiquer dans le motif du transfert" : "Référence à donner au guichet"}</span><b className="text-2xl tracking-wide text-brand-700">{p.data.reference}</b><span className="mt-1 block text-sm font-bold">{money(p.data.amount, p.data.currency)}</span></div>
                  {p.data.especes && <p className="whitespace-pre-line text-sm">{p.data.especes.instructions}</p>}
                  {session?.id === p.data.payerId && <Preuve reference={reference} preuve={p.data.meta.preuve} onDone={p.reload} />}
                  <Alert tone="info" title="Et ensuite ?">Dès que l&apos;équipe confirme la réception, tu es prévenu par e-mail et ton reçu est disponible ici.{p.data.kind === "accompagnement" ? " Un conseiller vérifie alors ton dossier." : ""}</Alert>
                </div>
              ) : p.data.status === "en_attente" && p.data.provider === "stripe" ? (
                <div className="card flex flex-col gap-4 rounded-3xl p-6">
                  <div className="flex items-center gap-3"><span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-700"><CreditCard size={22} /></span><span><b className="block">Carte bancaire</b><span className="text-[13px] text-ink-mute">Paiement sur la page sécurisée de Stripe.</span></span></div>
                  {retour === "stripe" ? <Loading label="Confirmation du paiement en cours…" /> : retour === "annule" ? <Alert tone="warn" title="Paiement interrompu">Aucun montant n&apos;a été débité. Tu peux reprendre le paiement.</Alert> : null}
                  {p.data.meta.lienPaiement && retour !== "stripe" && <a href={p.data.meta.lienPaiement} className="btn-primary"><CreditCard size={17} />Payer par carte</a>}
                </div>
              ) : p.data.status === "en_attente" && p.data.provider === "ebilling" ? (
                <div className="card flex flex-col items-center gap-4 rounded-3xl p-6 text-center">
                  <span className="relative flex h-20 w-20 items-center justify-center rounded-full bg-sun-100 text-[#a55a00]"><span className="absolute inset-0 animate-ping rounded-full bg-sun-100 opacity-60" /><Smartphone size={34} className="relative" /></span>
                  <div><b className="block text-lg">Valide le paiement sur ton téléphone</b><span className="text-sm text-ink-mute">{label}{p.data.meta.telephone ? ` · ${p.data.meta.telephone.replace(/(\d{3})(\d{2})(\d{2})(\d{2})/, "$1 $2 $3 $4")}` : ""} : une demande de {money(p.data.amount, p.data.currency)} t&apos;a été envoyée. Saisis ton code secret pour confirmer.</span></div>
                  <Loading label="En attente de la confirmation de l'opérateur…" />
                  <Button variant="ghost" icon={RefreshCw} loading={relance.pending} onClick={relancer}>Je n&apos;ai rien reçu : renvoyer la demande</Button>
                  {relance.error && <p className="text-sm font-semibold text-[#b8213f]">{relance.error}</p>}
                </div>
              ) : p.data.status === "en_attente" ? <div className="card flex items-center gap-3 rounded-3xl p-6"><Loading label="En attente de la confirmation de l'opérateur…" /></div> : null}
            </div>
            <aside className="card flex flex-col gap-3 rounded-3xl p-6">
              <b>Récapitulatif</b>
              <div className="flex justify-between text-sm"><span className="text-ink-mute">Montant</span><b>{m(p.data.amount, p.data.currency)}</b></div>
              {p.data.currency === "MAD" && <div className="flex justify-between gap-3 text-sm"><span className="text-ink-mute">Montant en dirhams</span><Prix mad={p.data.amount} bloc className="text-right" /></div>}
              <div className="flex justify-between text-sm"><span className="text-ink-mute">Frais opérateur</span><span>0</span></div>
              <div className="flex items-center justify-between rounded-2xl bg-gradient-to-r from-brand-950 to-brand-700 px-4 py-3.5 text-white"><span className="font-bold">Total</span><span className="text-right"><b className="block text-xl">{money(p.data.amount, p.data.currency)}</b>{eq(p.data.amount, p.data.currency) && <span className="block text-xs text-white/75">≈ {eq(p.data.amount, p.data.currency)}</span>}</span></div>
              {p.data.meta.escrow && <p className="text-xs text-ink-mute">Fonds protégés en séquestre : versés au bailleur après l&apos;état des lieux d&apos;entrée.</p>}
            </aside>
          </div>
        )}
      </main>
    </div>
  );
}

/** Preuve de paiement (reçu de l'agence, avis de virement, capture du transfert) : envoyée à l'équipe Navigoal pour confirmation. */
function Preuve({ reference, preuve, onDone }: { reference: string; preuve?: { documentId: string; nom: string; le: string }; onDone: () => void }) {
  const [ouvert, setOuvert] = useState(!preuve);
  const a = useAction();
  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-[#eef1f8] p-4">
      <b className="text-sm">Preuve de paiement</b>
      {preuve ? <p className="flex items-start gap-2 text-[13px] text-[#0b7a3d]"><CheckCircle2 size={16} className="mt-0.5 shrink-0" /><span>Preuve envoyée le {dateFr(preuve.le, true)} ({preuve.nom}) : l&apos;équipe Navigoal confirme la réception sous peu.</span></p>
        : <p className="text-[13px] text-ink-mute">Une fois le paiement effectué, dépose ici le reçu de l&apos;agence, l&apos;avis de virement ou la capture du transfert mobile money.</p>}
      {preuve && !ouvert && <button type="button" onClick={() => setOuvert(true)} className="self-start text-[13px] font-bold text-brand-600">Remplacer la preuve</button>}
      {ouvert && <FileDrop type="autre" libelle={`Preuve de paiement ${reference}`} compact onUploaded={(doc) => a.run(async () => { await api(`/paiements/${reference}/preuve`, { body: { documentId: doc.id } }); setOuvert(false); onDone(); })} />}
      <FormError error={a.error} />
    </div>
  );
}
