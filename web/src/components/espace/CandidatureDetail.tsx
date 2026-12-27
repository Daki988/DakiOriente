"use client";
import Link from "@/components/ui/Link";
import { useSearchParams } from "next/navigation";
import { motion } from "framer-motion";
import { AlertCircle, CalendarClock, CheckCircle2, CreditCard, Download, FileText, KeyRound, ListChecks, MessageCircle, Paperclip, Printer, Sparkles, Upload, UsersRound } from "lucide-react";
import { useState } from "react";
import { EtabLogo } from "@/components/ui/EtabLogo";
import { EtabPhoto } from "@/components/ui/EtabPhoto";
import { Alert, Button, Loading, PageHeader, Panel, StatusBadge, Timeline, dateFr, statusLabel, useToast } from "@/components/app/kit";
import { docLabel } from "@/components/app/form";
import { api, apiUrl } from "@/lib/api";
import { useAction, useApi } from "@/hooks/useApi";
import { etabById } from "@/lib/data";
import { ConversationThread } from "./Conversation";
import { AppProgress } from "./AppProgress";
import { ScolaritePaiement } from "./ScolaritePaiement";
import type { AppDetail } from "./types";
import { useMontant } from "@/components/ui/Devise";

const FLOW = ["brouillon", "paiement_requis", "verification_navigoal", "soumise", "en_verification", "complet", "en_traitement"];
type Offre = { fraisDossier: { prix: number; voeux: number }; couverture: { formule: string | null; nom: string | null; expireLe: string | null }; packsVisibles: boolean };
type Conv = { id: string; contextKind: string | null; contextId: string | null; unread: number }[];
type Housing = { id: string; title: string; quartier: string | null; rent: number; currency: string; verification: string; nearEstablishments: { id: string; minutes: number }[] }[];

export function CandidatureDetail({ id, asParent = false }: { id: string; asParent?: boolean }) {
  const { m } = useMontant();
  const toast = useToast();
  const params = useSearchParams();
  const d = useApi<AppDetail>(`/candidatures/${id}`);
  const convs = useApi<Conv>("/conversations");
  const a = useAction();
  const [firstMsg, setFirstMsg] = useState("");
  const conv = convs.data?.find((c) => c.contextKind === "application" && c.contextId === id);
  const etabId = d.data?.establishment.id;
  const near = useApi<Housing>(d.data?.application.status === "acceptee" && etabId ? `/logements?etablissement=${etabId}` : null);
  const offre = useApi<Offre>(d.data ? `/accompagnement${asParent ? `?eleve=${d.data.student.id}` : ""}` : null);
  if (d.error) return <Alert tone="error" title="Candidature introuvable">{d.error.message}</Alert>;
  if (!d.data) return <Loading />;
  const { application: app, program: p, establishment: e, events, documents, missing, pieces } = d.data;
  const retournees = documents.filter((x) => x.status === "refuse" && x.motifRetour);
  const frais = offre.data?.fraisDossier ?? null;
  const final = ["acceptee", "refusee", "desistee"].includes(app.status);
  const reached = new Set(events.map((x) => x.status));
  const steps = [
    // « Frais de dossier à régler » n'apparaît que si le vœu a attendu le règlement.
    ...FLOW.filter((s) => s !== "paiement_requis" || reached.has(s) || app.status === s).map((s) => {
      const ev = [...events].reverse().find((x) => x.status === s);
      const isCurrent = !final && app.status === s;
      return { title: statusLabel(s), date: ev ? dateFr(ev.createdAt, true) : undefined, note: ev?.note, state: (reached.has(s) ? (isCurrent ? "current" : "done") : "todo") as "done" | "current" | "todo" };
    }),
    final ? { title: statusLabel(app.status), date: dateFr(app.decidedAt ?? app.updatedAt, true), note: app.decisionNote, state: (app.status === "acceptee" ? "done" : "bad") as "done" | "bad" } : { title: "Décision", state: "todo" as const },
  ];
  const startConv = () => a.run(async () => { await api("/conversations", { body: { candidature: id, texte: firstMsg } }); setFirstMsg(""); await convs.reload(); toast("Message envoyé à l'établissement"); });
  const withdraw = () => { if (confirm("Te désister de cette candidature ?")) a.run(async () => { await api(`/candidatures/${id}/desister`, { method: "POST" }); await d.reload(); }); };

  return (
    <>
      <PageHeader crumbs={asParent ? [["Vue d'ensemble", "/parent"], [`#${app.number}`]] : [["Mes candidatures", "/espace/candidatures"], [`#${app.number}`]]}
        title={<span className="flex items-center gap-3 sm:gap-4"><EtabLogo e={etabById[e.id] ?? e} size={48} /><span>{p.title}</span></span>} badge={<StatusBadge status={app.status} />}
        sub={`${e.nom} · ${app.campus ? `campus de ${app.campus}` : e.ville}, Maroc · candidature n° ${app.number}`}
        actions={<><Button variant="ghost" icon={Printer} onClick={() => window.print()}>Imprimer</Button>{app.submittedAt && <a href={apiUrl(`/candidatures/${id}/bordereau.pdf`)} target="_blank" className="btn-ghost"><Download size={16} />Bordereau PDF</a>}</>} />
      <div className="card mb-5 rounded-[20px] p-4 sm:p-5"><AppProgress status={app.status} transmise={!!app.transmiseLe} /></div>
      {params.get("paiement") === "parent" && <div className="mb-5"><Alert tone="info" title="Demande de paiement envoyée à ton parent">Ton dossier est enregistré ; il passera au statut « Paiement confirmé » dès que ton parent aura réglé les frais.</Alert></div>}
      {app.status === "verification_navigoal" && <div className="mb-5"><Alert tone="info" title="Un conseiller Navigoal vérifie ton dossier">Il contrôle chaque pièce avant de transmettre ta candidature à {e.sigle}. Tu seras prévenu·e par notification, e-mail et SMS.</Alert></div>}
      {app.status === "paiement_requis" && (
        <motion.div initial={{ y: -16, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="mb-5">
          <Alert tone="warn" title="Dernière étape : les frais de dossier" action={<Link href={asParent ? `/parent/accompagnement?eleve=${d.data.student.id}` : "/espace/accompagnement"} className="btn-primary py-2.5"><CreditCard size={16} />{asParent ? "Régler pour mon enfant" : "Régler les frais de dossier"}</Link>}>
            {asParent ? "Le vœu est enregistré." : "Ton vœu est enregistré."} Un conseiller Navigoal vérifie le dossier dès le règlement des frais de dossier{frais ? ` (${frais.prix.toLocaleString("fr-FR")} F CFA, une seule fois pour l'année et jusqu'à ${frais.voeux} vœux, non remboursables)` : ""}, puis l&apos;envoie à {e.sigle} s&apos;il est complet et conforme.
          </Alert>
        </motion.div>
      )}
      {app.status === "piece_demandee" && (
        <motion.div initial={{ y: -16, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="mb-5">
          {app.transmiseLe ? (
            <Alert tone="error" title={`Pièce demandée par ${e.sigle} : ${app.requestedDocuments.map(docLabel).join(", ")}`} action={asParent ? undefined : <Link href="/espace/dossier" className="btn bg-[#d42a50] py-2.5 text-white"><Upload size={16} />Déposer la pièce</Link>}>
              {app.decisionNote ?? "Ajoute la pièce puis renvoie ton dossier pour poursuivre l'étude de ta candidature."}
            </Alert>
          ) : (
            <Alert tone="error" title="L'équipe Navigoal te demande de corriger ton dossier" action={asParent ? undefined : <Link href="/espace/dossier" className="btn bg-[#d42a50] py-2.5 text-white"><Upload size={16} />Corriger mon dossier</Link>}>
              <ul className="mt-1 flex list-disc flex-col gap-1 pl-5">
                {retournees.map((doc) => <li key={doc.id}><b>{doc.label || docLabel(doc.type)}</b> : {doc.motifRetour}</li>)}
                {app.requestedDocuments.filter((t) => !retournees.some((r) => r.type === t)).map((t) => <li key={t}><b>{docLabel(t)}</b> : pièce manquante</li>)}
              </ul>
              <span className="mt-2 block">Remplace ces pièces dans ton dossier, puis renvoie-le depuis ta liste de vœux : il sera vérifié à nouveau, sans nouveaux frais.</span>
            </Alert>
          )}
        </motion.div>
      )}
      {app.status === "acceptee" && !app.choisieLe && (
        <div className="mb-5"><Alert tone="success" title={`${e.nom} t'accepte !`} action={asParent ? undefined : <Link href="/espace/candidatures" className="btn-primary py-2.5">Choisir mon école</Link>}>
          {asParent ? "Votre enfant doit choisir une seule école parmi ses admissions pour poursuivre ses démarches." : "Choisis une seule école parmi tes admissions, depuis ta liste de candidatures : tes démarches (inscription, attestation) se poursuivent avec elle."}
        </Alert></div>
      )}
      {app.status === "acceptee" && app.choisieLe && (
        <div className="mb-5"><Alert tone="success" title={app.attestation ? `Attestation ${app.attestation.nature === "inscription" ? "d'inscription" : "de pré-inscription"} disponible` : `${asParent ? "École choisie" : "Ton école"} : ${e.nom}`} action={app.attestation ? <a href={apiUrl(`/documents/${app.attestation.documentId}/fichier`)} className="btn-primary py-2.5"><Download size={16} />Télécharger</a> : undefined}>
          {app.attestation ? `Déposée par ${e.sigle} le ${dateFr(app.attestation.le)}.` : `${e.sigle} te transmettra ton attestation de pré-inscription ou d'inscription selon ses conditions (souvent après le premier paiement de la scolarité).`}
        </Alert></div>
      )}
      {app.status === "acceptee" && app.choisieLe && <div className="mb-6"><ScolaritePaiement applicationId={id} ecole={e.sigle} /></div>}
      <div className="grid items-start gap-6 xl:grid-cols-[1fr_1fr_360px]">
        <Panel title="Suivi du dossier" icon={ListChecks} action={<span className="chip bg-[#e8f8ef] text-[#0b7a3d]">{steps.filter((s) => s.state === "done").length} / {steps.length} étapes</span>}>
          <Timeline steps={steps} />
          {!asParent && !final && app.status !== "brouillon" && <button onClick={withdraw} className="self-start text-xs font-bold text-ink-mute underline">Me désister</button>}
        </Panel>
        <div className="flex flex-col gap-6">
          <Panel title="Pièces jointes" icon={Paperclip} action={<Link href="/espace/documents" className="text-[13px] font-bold text-brand-600">Gérer</Link>}>
            {documents.map((doc) => (
              <a key={doc.id} href={apiUrl(`/documents/${doc.id}/fichier`)} target="_blank" className={`flex flex-wrap items-center gap-3 rounded-2xl border p-3 hover:border-brand-200 ${doc.status === "refuse" ? "border-[#ffd0d9]" : "border-[#eef1f8]"}`}>
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600"><FileText size={18} /></span>
                <span className="min-w-0 flex-1"><b className="block text-sm">{doc.label || docLabel(doc.type)}</b><span className="block truncate text-xs text-ink-mute">{doc.fileName} · {(doc.size / 1024).toFixed(0)} Ko</span></span>
                <StatusBadge status={doc.status === "refuse" ? "a_corriger" : doc.status} />
                {doc.motifRetour && doc.status === "refuse" && <span className="w-full rounded-xl bg-[#ffecef] px-3 py-2 text-[12px] font-semibold text-[#b8213f]">{doc.motifRetour}</span>}
              </a>
            ))}
            {missing.map((t) => <div key={t} className="flex items-center gap-3 rounded-2xl border border-[#ffd0d9] p-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#ffecef] text-[#b8213f]"><AlertCircle size={18} /></span><b className="flex-1 text-sm">{pieces.find((x) => x.code === t)?.libelle ?? docLabel(t)}</b><span className="chip bg-[#ffecef] text-[#b8213f]">Manquante</span></div>)}
            {!documents.length && !missing.length && <p className="text-sm text-ink-mute">Aucune pièce jointe.</p>}
          </Panel>
          <Panel title={`Messages avec ${e.sigle}`} icon={MessageCircle}>
            {conv ? <ConversationThread id={conv.id} compact /> : asParent ? <p className="text-sm text-ink-mute">Aucun échange avec l&apos;établissement pour l&apos;instant.</p> : app.status === "brouillon" ? <p className="text-sm text-ink-mute">Envoie ta candidature pour pouvoir échanger avec l&apos;établissement.</p> : (
              <div className="flex flex-col gap-2">
                <textarea value={firstMsg} onChange={(ev) => setFirstMsg(ev.target.value)} className="input min-h-[90px]" placeholder={`Une question pour ${e.sigle} sur ta candidature ?`} aria-label="Premier message" />
                <Button onClick={startConv} loading={a.pending} disabled={!firstMsg.trim()} className="self-end">Envoyer</Button>
              </div>
            )}
          </Panel>
        </div>
        <div className="flex flex-col gap-6">
          <section className="card flex flex-col gap-3 rounded-[22px] p-5">
            <div className="flex items-center gap-3"><EtabLogo e={etabById[e.id] ?? e} size={44} /><span><b className="block">{e.sigle}</b><span className="text-xs text-ink-mute">{e.ville.split("/")[0].trim()}</span></span></div>
            {etabById[e.id] && <EtabPhoto e={etabById[e.id]} className="h-36" />}
            {[["Formation", p.title], ["Durée", p.durationYears ? `${p.durationYears} ans` : "—"], ["Rentrée", p.startDate ?? "Septembre"]].map(([k, v]) => <div key={k} className="flex justify-between gap-3 text-[13px]"><span className="text-ink-mute">{k}</span><b className="text-right">{v}</b></div>)}
          </section>
          {app.status === "acceptee" && (
            <Panel tone="green" title="Tu es admis·e ! 🎉" icon={CheckCircle2}>
              <span className="text-[13px] text-ink-mute">Décision du {dateFr(app.decidedAt)}{app.decisionNote ? ` · « ${app.decisionNote} »` : ""}</span>
              <a href={apiUrl(`/candidatures/${id}/attestation.pdf`)} target="_blank" className="btn-primary py-2.5"><Download size={16} />Attestation d&apos;admission</a>
              {!asParent && <Link href="/espace/profil#parent" className="btn-ghost py-2.5"><UsersRound size={16} />Partager avec mon parent</Link>}
            </Panel>
          )}
          {app.status === "acceptee" && !["medium", "premium"].includes(offre.data?.couverture.formule ?? "") && (
            <Panel title="Et maintenant, jusqu'à ton arrivée ?" icon={Sparkles}>
              <span className="text-[13px] text-ink-soft">Préinscription, billet, visa, assurance, logement : nos packs d&apos;accompagnement te suivent jusqu&apos;à la rentrée. Un conseiller Navigoal t&apos;en parle, sans frais.</span>
              <Link href={asParent ? "/parent/conseiller?sujet=packs" : "/espace/conseiller?sujet=packs"} className="btn-ghost py-2.5"><CalendarClock size={16} />Parler des packs avec un conseiller</Link>
            </Panel>
          )}
          {app.status === "acceptee" && (
            <Panel tone="sun" title="Logements Navilease proches" icon={KeyRound}>
              {(near.data ?? []).slice(0, 3).map((h) => <Link key={h.id} href={`/navilease/logements/${h.id}`} className="flex flex-col rounded-2xl bg-white p-3 text-[13px] hover:shadow-card"><b>{h.title}</b><span className="text-ink-mute">{h.nearEstablishments.find((n) => n.id === e.id)?.minutes ?? "—"} min · {m(h.rent, h.currency)} / mois</span></Link>)}
              {near.data && !near.data.length && <p className="text-[13px] text-ink-mute">De nouveaux logements vérifiés arrivent près de {e.sigle}. Crée une alerte pour être prévenu·e.</p>}
              <Link href={`/navilease/logements?etablissement=${e.id}`} className="btn-primary py-2.5">Voir tous les logements</Link>
            </Panel>
          )}
        </div>
      </div>
      {a.error && <p className="mt-3 text-sm font-semibold text-[#b8213f]">{a.error}</p>}
    </>
  );
}
