"use client";
import Link from "@/components/ui/Link";
import { motion } from "framer-motion";
import { CreditCard, FileText, ListChecks, Plus, Search, Send } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { EtabPhoto } from "@/components/ui/EtabPhoto";
import { EtabLogo } from "@/components/ui/EtabLogo";
import { Alert, Button, Empty, Loading, PageHeader, StatusBadge, Tabs, dateFr, useToast } from "@/components/app/kit";
import { useAction, useApi } from "@/hooks/useApi";
import { api } from "@/lib/api";
import { etabById } from "@/lib/data";
import { AppProgress } from "./AppProgress";
import type { AppRow } from "./types";
import { dateLongue } from "@/lib/calendrier";

type Tab = "toutes" | "en_cours" | "acceptees" | "refusees";
const groupOf = (s: string): Exclude<Tab, "toutes"> => (s === "acceptee" ? "acceptees" : s === "refusee" || s === "desistee" ? "refusees" : "en_cours");

type Offre = { anneeScolaire: string; fraisDossier: { prix: number; voeux: number; utilises: number }; couverture: { formule: string | null } };
type Envoi = { envoyes: number; erreurs: { id: string; number: string; message: string }[]; paiementRequis: boolean };

/** « Mes candidatures » (planche) : liste de vœux (10 par année scolaire), envoi groupé, onglets et suivi par étapes. */
export function Candidatures() {
  const { data, loading, reload } = useApi<AppRow[]>("/candidatures");
  const offre = useApi<Offre>("/accompagnement");
  const router = useRouter();
  const toast = useToast();
  const envoi = useAction();
  const [erreurs, setErreurs] = useState<Envoi["erreurs"]>([]);
  const brouillons = (data ?? []).filter((r) => r.a.status === "brouillon").length;
  const enAttente = (data ?? []).filter((r) => r.a.status === "paiement_requis").length;
  const envoyerListe = () => envoi.run(async () => {
    const r = await api<Envoi>("/candidatures/envoyer-liste", { body: {} });
    setErreurs(r.erreurs);
    await reload(); offre.reload();
    if (r.envoyes) toast(r.paiementRequis ? `${r.envoyes} vœu${r.envoyes > 1 ? "x" : ""} enregistré${r.envoyes > 1 ? "s" : ""} : il reste les frais de dossier.` : `${r.envoyes} dossier${r.envoyes > 1 ? "s" : ""} envoyé${r.envoyes > 1 ? "s" : ""} en vérification.`);
    if (r.paiementRequis && !r.erreurs.length) router.push("/espace/accompagnement");
  });
  const v = offre.data?.fraisDossier;
  const [tab, setTab] = useState<Tab>("toutes");
  const [q, setQ] = useState("");
  const rows = useMemo(() => (data ?? []).filter((r) => (tab === "toutes" || groupOf(r.a.status) === tab) && (!q || `${r.p.title} ${r.e.nom} ${r.e.sigle} ${r.a.number} ${r.a.campus ?? ""}`.toLowerCase().includes(q.toLowerCase()))), [data, tab, q]);
  const count = (g: Tab) => (data ?? []).filter((r) => groupOf(r.a.status) === g).length;
  return (
    <>
      <PageHeader title="Mes candidatures" sub="Suis l'état de tes candidatures en temps réel." actions={<Link href="/formations" className="btn-primary min-h-[44px]"><Plus size={17} />Ajouter un vœu</Link>} />
      {v && (
        <section className="card mb-4 flex flex-col gap-3 rounded-[20px] p-4 sm:flex-row sm:items-center sm:p-5">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600"><ListChecks size={20} /></span>
          <div className="min-w-0 flex-1">
            <b className="block">Ma liste de vœux {offre.data!.anneeScolaire} : {v.utilises} / {v.voeux}</b>
            <div className="mt-1.5 h-2 max-w-sm overflow-hidden rounded-full bg-[#eef1f8]"><div className="h-full rounded-full bg-brand-500" style={{ width: `${Math.min(100, (v.utilises / v.voeux) * 100)}%` }} /></div>
            <span className="mt-1 block text-[13px] text-ink-mute">{brouillons ? `${brouillons} vœu${brouillons > 1 ? "x" : ""} en préparation : complète chaque dossier, puis envoie ta liste.` : v.utilises < v.voeux ? `Tu peux encore ajouter ${v.voeux - v.utilises} formation${v.voeux - v.utilises > 1 ? "s" : ""}.` : "Ta liste est complète pour cette année scolaire."}</span>
          </div>
          {brouillons > 0 && <Button icon={Send} onClick={envoyerListe} loading={envoi.pending} className="min-h-[44px] shrink-0">Envoyer ma liste de vœux</Button>}
        </section>
      )}
      {envoi.error && <div className="mb-4"><Alert tone="error">{envoi.error}</Alert></div>}
      {erreurs.length > 0 && <div className="mb-4"><Alert tone="warn" title="Certains vœux ne sont pas encore complets">
        <ul className="mt-1 flex list-disc flex-col gap-1 pl-5">{erreurs.map((x) => <li key={x.id}><Link href={`/espace/candidatures/nouvelle?id=${x.id}`} className="font-bold text-brand-700">n° {x.number}</Link> : {x.message}</li>)}</ul>
      </Alert></div>}
      {enAttente > 0 && !offre.data?.couverture.formule && <div className="mb-4"><Alert tone="warn" title={`${enAttente} vœu${enAttente > 1 ? "x" : ""} en attente des frais de dossier`} action={<Link href="/espace/accompagnement" className="btn-primary py-2"><CreditCard size={16} />Régler les frais de dossier</Link>}>Un seul règlement pour toute ta liste de l&apos;année ; un conseiller Navigoal vérifie ensuite ton dossier.</Alert></div>}
      <div className="mb-4 flex flex-col gap-3 sm:mb-5 lg:flex-row lg:items-center lg:justify-between">
        <Tabs value={tab} onChange={setTab} items={[["toutes", `Toutes (${data?.length ?? 0})`], ["en_cours", `En cours (${count("en_cours")})`], ["acceptees", `Acceptées (${count("acceptees")})`], ["refusees", `Refusées (${count("refusees")})`]]} />
        <label className="flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 lg:w-72"><Search size={16} className="text-ink-mute" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Formation, établissement, numéro…" className="w-full bg-transparent text-[15px] outline-none sm:text-sm" aria-label="Rechercher une candidature" /></label>
      </div>
      {loading ? <Loading /> : !rows.length ? (
        <Empty icon={FileText} title={data?.length ? "Aucune candidature dans cette catégorie" : "Tu n'as pas encore de candidature"} text="Choisis une formation dans le catalogue, puis clique sur « Candidater maintenant »." action={<Link href="/formations" className="btn-primary">Rechercher une formation</Link>} />
      ) : (
        <div className="flex flex-col gap-3">
          {rows.map((r, k) => {
            const e = etabById[r.e.id];
            const href = r.a.status === "brouillon" ? `/espace/candidatures/nouvelle?id=${r.a.id}` : `/espace/candidatures/${r.a.id}`;
            return (
              <motion.article key={r.a.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: k * 0.04 }} className="card flex flex-col gap-4 rounded-[20px] p-4 sm:p-5 lg:flex-row lg:items-center">
                <div className="flex min-w-0 items-center gap-3 sm:gap-4 lg:w-[38%]">
                  {e ? <EtabPhoto e={e} className="hidden h-[72px] w-[96px] shrink-0 sm:block" rounded="rounded-xl" /> : null}
                  <span className="sm:hidden"><EtabLogo e={e ?? r.e} size={48} /></span>
                  <div className="min-w-0">
                    <b className="line-clamp-2 leading-snug">{r.p.title}</b>
                    <span className="block truncate text-[13px] text-ink-mute">{r.e.nom}{r.a.campus ? ` · campus de ${r.a.campus}` : ""}</span>
                    <span className="text-xs text-ink-mute">n° {r.a.number}</span>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 lg:w-[150px] lg:flex-col lg:items-start">
                  <StatusBadge status={r.a.status} />
                  {r.cal ? <span className={`text-xs font-semibold ${r.cal.ouvert ? "text-[#a55a00]" : "text-ink-mute"}`}>{r.cal.ouvert ? `À envoyer avant le ${dateLongue(r.cal.cloture)}` : `Envoi possible à partir du ${dateLongue(r.cal.ouverture)}`}</span>
                    : <span className="text-xs text-ink-mute">{r.a.submittedAt ? `envoyée le ${dateFr(r.a.submittedAt)}` : `modifiée le ${dateFr(r.a.updatedAt)}`}</span>}
                </div>
                <div className="min-w-0 flex-1"><AppProgress status={r.a.status} transmise={!!(r.a as { transmiseLe?: string | null }).transmiseLe} compact /></div>
                <Link href={href} className="btn-ghost min-h-[42px] shrink-0 px-4 py-2 text-[13px]">{r.a.status === "brouillon" ? "Reprendre" : "Voir le détail"}</Link>
              </motion.article>
            );
          })}
        </div>
      )}
    </>
  );
}
