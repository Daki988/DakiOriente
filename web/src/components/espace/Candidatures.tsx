"use client";
// « Mes candidatures » (décembre 2026) : le parcours de l'élève en six étapes.
//   1. Liste de vœux : il ajoute des formations (10 au plus par année scolaire, réglable).
//   2. Dossier : il renseigne une seule fois ses pièces (/espace/dossier), valables pour tous ses vœux.
//   3. Il clôture sa liste et soumet son dossier à l'équipe Navigoal : les frais de dossier sont demandés
//      (mobile money, virement ou espèces en agence, preuve de paiement à déposer).
//   4. Paiement confirmé : un conseiller vérifie le dossier, puis l'envoie d'un coup à toutes les écoles de la liste.
//   5. Les écoles répondent.
//   6. Il choisit une seule école parmi ses admissions, jusqu'à l'attestation de pré-inscription ou d'inscription.
// Toutes les écoles refusent après paiement : invitation à un rendez-vous sans frais avec un conseiller.
import Link from "@/components/ui/Link";
import { motion } from "framer-motion";
import { Award, BadgeCheck, CalendarClock, Check, CreditCard, FileText, Headset, ListChecks, Lock, Plus, Search, Send, Trash2 } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { EtabPhoto } from "@/components/ui/EtabPhoto";
import { EtabLogo } from "@/components/ui/EtabLogo";
import { Alert, Button, Dialog, Empty, Loading, PageHeader, StatusBadge, Tabs, dateFr, useToast } from "@/components/app/kit";
import { Select } from "@/components/app/form";
import { useAction, useApi } from "@/hooks/useApi";
import { api, apiUrl } from "@/lib/api";
import { etabById } from "@/lib/data";
import { AppProgress } from "./AppProgress";
import type { AppRow } from "./types";
import type { DossierEleve } from "./MonDossier";
import { dateLongue } from "@/lib/calendrier";

type Tab = "toutes" | "en_cours" | "acceptees" | "refusees";
const groupOf = (s: string): Exclude<Tab, "toutes"> => (s === "acceptee" ? "acceptees" : s === "refusee" || s === "desistee" ? "refusees" : "en_cours");

type Offre = { anneeScolaire: string; fraisDossier: { prix: number; voeux: number; utilises: number }; couverture: { formule: string | null }; listeCloturee: string | null; paiementEnCours: { reference: string | null } | null };
type Envoi = { envoyes: number; erreurs: { id: string; number: string; message: string }[]; paiementRequis: boolean };
const ETAPES = ["Liste de vœux", "Dossier", "Frais de dossier", "Vérification", "Réponses des écoles", "Choix et inscription"];
const fcfa = (n: number) => `${n.toLocaleString("fr-FR")} F CFA`;

export function Candidatures() {
  const { data, loading, reload } = useApi<AppRow[]>("/candidatures");
  const offre = useApi<Offre>("/accompagnement");
  const dossier = useApi<DossierEleve>("/moi/dossier");
  const router = useRouter();
  const params = useSearchParams();
  const toast = useToast();
  const envoi = useAction();
  const act = useAction();
  const [erreurs, setErreurs] = useState<Envoi["erreurs"]>([]);
  const [confirmer, setConfirmer] = useState(false);
  const [choix, setChoix] = useState<AppRow | null>(null);
  useEffect(() => { if (params.get("ajoute")) { toast("Formation ajoutée à ta liste de vœux"); router.replace("/espace/candidatures", { scroll: false }); } }, [params, router, toast]);

  const all = useMemo(() => data ?? [], [data]);
  const brouillons = all.filter((r) => r.a.status === "brouillon");
  const aCorriger = all.filter((r) => r.a.status === "piece_demandee" && !r.a.transmiseLe);
  const enAttente = all.filter((r) => r.a.status === "paiement_requis");
  const enVerif = all.filter((r) => r.a.status === "verification_navigoal");
  const transmises = all.filter((r) => r.a.transmiseLe);
  const acceptees = all.filter((r) => r.a.status === "acceptee");
  const choisie = all.find((r) => r.a.choisieLe);
  const toutRefuse = transmises.length > 0 && transmises.some((r) => r.a.status === "refusee") && transmises.every((r) => r.a.status === "refusee" || r.a.status === "desistee");
  const couvert = !!offre.data?.couverture.formule;
  const v = offre.data?.fraisDossier;
  const manquantes = dossier.data?.manquantes ?? 0;
  const sansCampus = brouillons.filter((r) => r.p.campuses.length > 1 && !r.a.campus);
  const etape = choisie ? 5 : transmises.length ? 4 : enVerif.length || aCorriger.length ? 3 : enAttente.length ? 2 : brouillons.length ? (manquantes ? 1 : 0) : 0;
  const pretAEnvoyer = (brouillons.length > 0 || aCorriger.length > 0) && !manquantes && !sansCampus.length;

  const soumettre = () => envoi.run(async () => {
    const r = await api<Envoi>("/candidatures/envoyer-liste", { body: {} });
    setErreurs(r.erreurs); setConfirmer(false);
    await Promise.all([reload(), offre.reload(), dossier.reload()]);
    if (!r.envoyes) return;
    toast(r.paiementRequis ? "Dossier soumis : il reste les frais de dossier." : "Dossier envoyé en vérification à l'équipe Navigoal.");
    if (r.paiementRequis) router.push("/espace/accompagnement");
  });
  const retirer = (r: AppRow) => act.run(async () => { await api(`/candidatures/${r.a.id}`, { method: "DELETE" }); toast("Vœu retiré de ta liste"); await Promise.all([reload(), offre.reload(), dossier.reload()]); });
  const campus = (r: AppRow, c: string) => act.run(async () => { await api(`/candidatures/${r.a.id}`, { method: "PATCH", body: { campus: c || null } }); await reload(); });
  const choisir = () => choix && act.run(async () => { await api(`/candidatures/${choix.a.id}/choisir`, { body: {} }); toast(`Tu as choisi ${choix.e.nom}`); setChoix(null); await reload(); });

  const [tab, setTab] = useState<Tab>("toutes");
  const [q, setQ] = useState("");
  const suivies = useMemo(() => all.filter((r) => r.a.status !== "brouillon"), [all]);
  const rows = useMemo(() => suivies.filter((r) => (tab === "toutes" || groupOf(r.a.status) === tab) && (!q || `${r.p.title} ${r.e.nom} ${r.e.sigle} ${r.a.number} ${r.a.campus ?? ""}`.toLowerCase().includes(q.toLowerCase()))), [suivies, tab, q]);
  const count = (g: Tab) => suivies.filter((r) => groupOf(r.a.status) === g).length;
  const cloturee = !!offre.data?.listeCloturee;

  return (
    <>
      <PageHeader title="Mes candidatures" sub="Ta liste de vœux, ton dossier unique et les réponses des écoles."
        actions={!cloturee && (!v || v.utilises < v.voeux) ? <Link href="/formations" className="btn-primary min-h-[44px]"><Plus size={17} />Ajouter un vœu</Link> : undefined} />

      {loading || !offre.data ? <Loading /> : (
        <>
          <ol className="card mb-5 grid grid-cols-3 gap-x-1 gap-y-3 rounded-[22px] p-3 sm:grid-cols-6 sm:p-4" aria-label="Étapes de ta candidature">
            {ETAPES.map((t, i) => (
              <li key={t} className="flex flex-col items-center gap-1 text-center" aria-current={i === etape ? "step" : undefined}>
                <span className={`flex h-8 w-8 items-center justify-center rounded-full text-sm font-bold ${i < etape ? "bg-brand-600 text-white" : i === etape ? "bg-brand-600 text-white ring-4 ring-brand-100" : "border-2 border-[#dbe3f7] bg-white text-ink-mute"}`}>{i < etape ? <Check size={15} /> : i + 1}</span>
                <span className={`text-[11px] font-bold leading-tight sm:text-xs ${i === etape ? "text-ink" : "text-ink-mute"}`}>{t}</span>
              </li>
            ))}
          </ol>

          {choisie && (
            <section className="card mb-4 flex flex-col gap-3 rounded-[22px] border-2 border-[#9fdcb7] p-4 sm:flex-row sm:items-center sm:p-5">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#e8f8ef] text-[#0b7a3d]"><Award size={21} /></span>
              <span className="min-w-0 flex-1"><b className="block">Ton école : {choisie.e.nom}</b><span className="text-[13px] text-ink-mute">{choisie.p.title} · {choisie.a.attestation ? `attestation ${choisie.a.attestation.nature === "inscription" ? "d'inscription" : "de pré-inscription"} disponible` : "l'école te transmettra ton attestation de pré-inscription ou d'inscription selon ses conditions."}</span></span>
              {choisie.a.attestation ? <a href={apiUrl(`/documents/${choisie.a.attestation.documentId}/fichier`)} className="btn-primary min-h-[44px] shrink-0"><Award size={16} />Télécharger l&apos;attestation</a>
                : <Link href={`/espace/candidatures/${choisie.a.id}`} className="btn-ghost min-h-[44px] shrink-0">Suivre mes démarches</Link>}
            </section>
          )}

          {!choisie && acceptees.length > 0 && (
            <div className="mb-4"><Alert tone="success" title={acceptees.length > 1 ? `Bravo, ${acceptees.length} écoles t'acceptent ! Choisis celle où tu continues` : "Bravo, une école t'accepte ! Confirme ton choix pour continuer"}>
              Une seule école par année : tes démarches (inscription, attestation, paiement de la scolarité) se poursuivent avec elle. Clique sur « Choisir cette école » à côté de l&apos;admission retenue.
            </Alert></div>
          )}

          {toutRefuse && couvert && !acceptees.length && (
            <div className="mb-4"><Alert tone="warn" title="Aucune admission pour le moment : un conseiller Navigoal peut t'aider" action={<Link href="/espace/conseiller?sujet=refus" className="btn-primary py-2"><Headset size={16} />Prendre rendez-vous</Link>}>
              Toutes tes écoles ont répondu par la négative. Prends rendez-vous, sans frais, avec un conseiller pour comprendre ces refus et trouver d&apos;autres formations ou écoles.
            </Alert></div>
          )}

          {enAttente.length > 0 && !couvert && (
            <div className="mb-4"><Alert tone="warn" title={`Dossier soumis : frais de dossier à régler (${fcfa(v!.prix)})`} action={<Link href="/espace/accompagnement" className="btn-primary py-2"><CreditCard size={16} />{offre.data.paiementEnCours?.reference ? "Voir mon paiement" : "Régler les frais"}</Link>}>
              Mobile money, virement ou espèces en agence, puis dépose ta preuve de paiement. Ces frais ne sont pas remboursables. Dès que l&apos;équipe Navigoal confirme la réception, un conseiller vérifie ton dossier ({enAttente.length} vœu{enAttente.length > 1 ? "x" : ""}).
            </Alert></div>
          )}

          {enVerif.length > 0 && (
            <div className="mb-4"><Alert tone="info" title="Ton dossier est en vérification">Un conseiller Navigoal contrôle tes pièces. S&apos;il est complet et conforme, il est envoyé d&apos;un coup aux {enVerif.length} école{enVerif.length > 1 ? "s" : ""} de ta liste ; sinon il te dit quelles pièces remplacer.</Alert></div>
          )}

          {aCorriger.length > 0 && (
            <section className="card mb-4 flex flex-col gap-3 rounded-[22px] border-2 border-[#f3b8c4] p-4 sm:p-5">
              <b className="flex items-center gap-2 text-[#b8213f]"><FileText size={18} />Ton dossier est à corriger</b>
              <span className="text-sm text-ink-soft">L&apos;équipe Navigoal t&apos;a retourné des pièces : remplace-les dans ton dossier, puis renvoie-le (sans nouveaux frais).</span>
              <span className="flex flex-wrap gap-2"><Link href="/espace/dossier" className="btn-ghost min-h-[44px]">Corriger mon dossier{manquantes ? ` (${manquantes} pièce${manquantes > 1 ? "s" : ""})` : ""}</Link>
                {!brouillons.length && <Button icon={Send} onClick={soumettre} loading={envoi.pending} disabled={!!manquantes} className="min-h-[44px]">Renvoyer mon dossier</Button>}</span>
            </section>
          )}

          {(brouillons.length > 0 || (!cloturee && !suivies.length)) && (
            <section className="card mb-5 flex flex-col gap-4 rounded-[22px] p-4 sm:p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600"><ListChecks size={20} /></span>
                <div className="min-w-0 flex-1">
                  <b className="block">Ma liste de vœux {offre.data.anneeScolaire} : {v!.utilises} / {v!.voeux}</b>
                  <div className="mt-1.5 h-2 max-w-sm overflow-hidden rounded-full bg-[#eef1f8]"><div className="h-full rounded-full bg-brand-500" style={{ width: `${Math.min(100, (v!.utilises / v!.voeux) * 100)}%` }} /></div>
                  <span className="mt-1 block text-[13px] text-ink-mute">{v!.utilises < v!.voeux ? `Tu peux encore ajouter ${v!.voeux - v!.utilises} formation${v!.voeux - v!.utilises > 1 ? "s" : ""}, ou clôturer ta liste maintenant.` : "Ta liste est complète."}</span>
                </div>
              </div>
              {!brouillons.length ? <Empty icon={ListChecks} title="Ta liste de vœux est vide" text="Ajoute les formations qui t'intéressent depuis le catalogue (bouton « Ajouter à ma liste de vœux »)." action={<Link href="/formations" className="btn-primary">Rechercher une formation</Link>} /> : (
                <ul className="flex flex-col gap-2">
                  {brouillons.map((r) => (
                    <li key={r.a.id} className="flex flex-col gap-2 rounded-2xl border border-[#eef1f8] p-3 sm:flex-row sm:items-center">
                      <span className="flex min-w-0 flex-1 items-center gap-3"><EtabLogo e={etabById[r.e.id] ?? r.e} size={40} />
                        <span className="min-w-0"><b className="line-clamp-2 text-sm leading-snug">{r.p.title}</b><span className="block truncate text-xs text-ink-mute">{r.e.nom}</span>
                          {r.cal && <span className={`text-xs font-semibold ${r.cal.ouvert ? "text-[#a55a00]" : "text-[#b8213f]"}`}>{r.cal.ouvert ? `Candidatures ouvertes jusqu'au ${dateLongue(r.cal.cloture)}` : `Candidatures ouvertes à partir du ${dateLongue(r.cal.ouverture)}`}</span>}</span></span>
                      {r.p.campuses.length > 1 && <Select aria-label={`Campus pour ${r.p.title}`} value={r.a.campus ?? ""} onChange={(e) => campus(r, e.target.value)} options={r.p.campuses.map((c) => [c, `Campus de ${c}`] as [string, string])} placeholder="Choisis le campus" className={!r.a.campus ? "border-[#e0a100]" : undefined} />}
                      <button type="button" onClick={() => retirer(r)} disabled={act.pending} className="btn-ghost min-h-[40px] shrink-0 px-3 py-1.5 text-[13px]" aria-label={`Retirer ${r.p.title} de ma liste`}><Trash2 size={14} />Retirer</button>
                    </li>
                  ))}
                </ul>
              )}
              {brouillons.length > 0 && (
                <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-center">
                  <Link href="/espace/dossier" className={`flex items-center gap-3 rounded-2xl p-3.5 ${manquantes ? "bg-sun-100" : "bg-[#e8f8ef]"}`}>
                    <FileText size={20} className={manquantes ? "text-[#a55a00]" : "text-[#0b7a3d]"} />
                    <span className="min-w-0 flex-1 text-sm"><b className="block">Mon dossier {manquantes ? `: ${manquantes} pièce${manquantes > 1 ? "s" : ""} à déposer` : "est complet"}</b><span className="text-ink-soft">Une seule fois pour tous tes vœux · {manquantes ? "Compléter mon dossier" : "Voir ou modifier"}</span></span>
                  </Link>
                  <Button icon={Lock} onClick={() => { envoi.setError(null); setConfirmer(true); }} disabled={!pretAEnvoyer} className="min-h-[48px]">Clôturer ma liste et soumettre mon dossier</Button>
                </div>
              )}
              {brouillons.length > 0 && !pretAEnvoyer && <span className="text-xs text-ink-mute">{manquantes ? "Dépose d'abord toutes les pièces obligatoires de ton dossier." : sansCampus.length ? "Choisis le campus de chaque vœu concerné." : ""}</span>}
            </section>
          )}

          {envoi.error && <div className="mb-4"><Alert tone="error">{envoi.error}</Alert></div>}
          {erreurs.length > 0 && <div className="mb-4"><Alert tone="warn" title="Ton dossier n'est pas parti : corrige d'abord ces vœux">
            <ul className="mt-1 flex list-disc flex-col gap-1 pl-5">{erreurs.map((x) => <li key={x.id}><b>n° {x.number}</b> : {x.message}</li>)}</ul>
            <span className="mt-1 block text-[13px]">Complète ton <Link href="/espace/dossier" className="font-bold text-brand-700">dossier</Link> ou retire le vœu concerné, puis soumets à nouveau.</span>
          </Alert></div>}

          {suivies.length > 0 && (
            <>
              <h2 className="mb-3 mt-2 text-lg font-extrabold">Suivi de mes candidatures</h2>
              <div className="mb-4 flex flex-col gap-3 sm:mb-5 lg:flex-row lg:items-center lg:justify-between">
                <Tabs value={tab} onChange={setTab} items={[["toutes", `Toutes (${suivies.length})`], ["en_cours", `En cours (${count("en_cours")})`], ["acceptees", `Acceptées (${count("acceptees")})`], ["refusees", `Refusées (${count("refusees")})`]]} />
                <label className="flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 lg:w-72"><Search size={16} className="text-ink-mute" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Formation, établissement, numéro…" className="w-full bg-transparent text-[15px] outline-none sm:text-sm" aria-label="Rechercher une candidature" /></label>
              </div>
              {!rows.length ? <Empty icon={FileText} title="Aucune candidature dans cette catégorie" /> : (
                <div className="flex flex-col gap-3">
                  {rows.map((r, k) => {
                    const e = etabById[r.e.id];
                    const peutChoisir = r.a.status === "acceptee" && !choisie;
                    return (
                      <motion.article key={r.a.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: k * 0.04 }} className={`card flex flex-col gap-4 rounded-[20px] p-4 sm:p-5 lg:flex-row lg:items-center ${r.a.choisieLe ? "ring-2 ring-[#0f8a46]" : ""}`}>
                        <div className="flex min-w-0 items-center gap-3 sm:gap-4 lg:w-[32%]">
                          {e ? <EtabPhoto e={e} className="hidden h-[72px] w-[96px] shrink-0 sm:block" rounded="rounded-xl" /> : null}
                          <span className="sm:hidden"><EtabLogo e={e ?? r.e} size={48} /></span>
                          <div className="min-w-0">
                            <b className="line-clamp-2 leading-snug">{r.p.title}</b>
                            <span className="block truncate text-[13px] text-ink-mute">{r.e.nom}{r.a.campus ? ` · campus de ${r.a.campus}` : ""}</span>
                            <span className="text-xs text-ink-mute">n° {r.a.number}</span>
                          </div>
                        </div>
                        <div className="flex items-center justify-between gap-2 lg:w-[150px] lg:flex-col lg:items-start">
                          {r.a.choisieLe ? <span className="chip bg-[#e8f8ef] text-[#0b7a3d]"><BadgeCheck size={13} />École choisie</span> : <StatusBadge status={r.a.status} />}
                          <span className="text-xs text-ink-mute">{r.a.submittedAt ? `soumise le ${dateFr(r.a.submittedAt)}` : `modifiée le ${dateFr(r.a.updatedAt)}`}</span>
                        </div>
                        <div className="min-w-0 flex-1 lg:min-w-[240px]"><AppProgress status={r.a.status} transmise={!!r.a.transmiseLe} compact /></div>
                        <span className={`flex shrink-0 flex-col gap-2 sm:flex-row ${peutChoisir ? "lg:flex-col" : ""}`}>
                          {peutChoisir && <Button icon={Award} onClick={() => setChoix(r)} className="min-h-[42px] px-4 py-2 text-[13px]">Choisir cette école</Button>}
                          <Link href={`/espace/candidatures/${r.a.id}`} className="btn-ghost min-h-[42px] px-4 py-2 text-[13px]">Voir le détail</Link>
                        </span>
                      </motion.article>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </>
      )}

      <Dialog open={confirmer} onClose={() => setConfirmer(false)} title="Clôturer ma liste et soumettre mon dossier">
        <div className="flex flex-col gap-3 text-sm">
          <p>Ton dossier part en une seule fois vers l&apos;équipe Navigoal pour {brouillons.length + aCorriger.length > 1 ? `tes ${brouillons.length + aCorriger.length} vœux` : "ton vœu"} :</p>
          <ul className="flex max-h-48 flex-col gap-1 overflow-auto rounded-xl bg-[#f6f8fe] p-3 text-[13px]">{[...brouillons, ...aCorriger].map((r) => <li key={r.a.id}><b>{r.e.sigle}</b> · {r.p.title}{r.a.campus ? ` (${r.a.campus})` : ""}</li>)}</ul>
          <p className="flex items-start gap-2"><Lock size={16} className="mt-0.5 shrink-0 text-brand-600" /><span>Ta liste {offre.data?.anneeScolaire} sera <b>clôturée</b> : tu ne pourras plus ajouter de formation cette année (un conseiller peut la rouvrir si besoin).</span></p>
          {!couvert && v && <p className="flex items-start gap-2"><CreditCard size={16} className="mt-0.5 shrink-0 text-brand-600" /><span>Les <b>frais de dossier</b> te seront demandés aussitôt : <b>{fcfa(v.prix)}</b>, une seule fois pour toute ta liste, par mobile money, virement ou espèces en agence. Ils ne sont <b>pas remboursables</b>. Tu déposeras ensuite ta preuve de paiement.</span></p>}
          <p className="flex items-start gap-2"><CalendarClock size={16} className="mt-0.5 shrink-0 text-brand-600" /><span>Paiement confirmé et dossier conforme : un conseiller l&apos;envoie à toutes les écoles de ta liste.</span></p>
          {envoi.error && <Alert tone="error">{envoi.error}</Alert>}
          <div className="flex flex-col-reverse justify-end gap-2 sm:flex-row"><Button variant="ghost" onClick={() => setConfirmer(false)}>Annuler</Button><Button icon={Send} onClick={soumettre} loading={envoi.pending}>Soumettre mon dossier</Button></div>
        </div>
      </Dialog>

      <Dialog open={!!choix} onClose={() => setChoix(null)} title={choix ? `Choisir ${choix.e.nom}` : ""}>
        {choix && (
          <div className="flex flex-col gap-3 text-sm">
            <p>Tu continues tes démarches avec <b>{choix.e.nom}</b> pour <b>{choix.p.title}</b> : inscription, paiement de la scolarité et attestation de pré-inscription ou d&apos;inscription.</p>
            {all.filter((r) => r.a.id !== choix.a.id && !["refusee", "desistee"].includes(r.a.status)).length > 0 && <Alert tone="warn">Tes autres candidatures encore ouvertes seront retirées ({all.filter((r) => r.a.id !== choix.a.id && !["refusee", "desistee"].includes(r.a.status)).map((r) => r.e.sigle).join(", ")}) et les écoles prévenues. Ce choix est définitif.</Alert>}
            {act.error && <Alert tone="error">{act.error}</Alert>}
            <div className="flex flex-col-reverse justify-end gap-2 sm:flex-row"><Button variant="ghost" onClick={() => setChoix(null)}>Annuler</Button><Button icon={Award} onClick={choisir} loading={act.pending}>Je choisis cette école</Button></div>
          </div>
        )}
      </Dialog>
    </>
  );
}
