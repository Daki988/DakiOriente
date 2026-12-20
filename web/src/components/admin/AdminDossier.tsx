"use client";
// Dossier d'un compte dans le back-office : identité, profil et projet, test d'orientation, parents, candidatures, pièces, Navi.
// Ouvert depuis Utilisateurs ou depuis « En ce moment » (Audience). Chaque consultation est journalisée.
import { ArrowLeft, Bot, CalendarClock, Download, FileText, Gem, GraduationCap, Heart, Mail, MessageCircle, Phone, Send, Target, User as UserIcon, Users } from "lucide-react";
import { useState } from "react";
import Link from "@/components/ui/Link";
import { Avatar, Chip, Loading, Panel, StatusBadge } from "@/components/app/kit";
import { DOC_TYPES } from "@/components/app/form";
import { useApi } from "@/hooks/useApi";
import { api, apiUrl } from "@/lib/api";
import { metierById, riasec, serieById } from "@/lib/data";
import { libelleApresEtudes } from "@/lib/apres-etudes";
import { AdminHeader, Flag, LoadError, ROLE_LABEL, ROLE_TONE } from "./shared";

type Dossier = {
  incomplet: { partie: string; erreur: string }[];
  compte: { id: string; prenom: string; nom: string; email: string | null; telephone: string | null; role: string; statut: string; pays: string | null; ville: string | null; anneeNaissance: number | null; emailVerifie: boolean; telephoneVerifie: boolean; inscritLe: string; derniereConnexion: string | null; acquisition: Record<string, string> | null };
  profil: null | { niveau: string | null; serie: string | null; etablissementActuel: string | null; diplome: string | null; domaine: string | null; interets: string[]; competences: string[]; projet: string | null; preferences: { pays?: string[]; villes?: string[]; budgetAnnuel?: number; devise?: string; apresEtudes?: string; logement?: { budget?: number; devise?: string; type?: string; colocation?: boolean } }; moyenne: number | null; mention: string | null; anneeBac: number | null; moyenneVerifiee: boolean; metiersVises: string[]; rentree: number | null; financement: Record<string, boolean>; visibleEcoles: boolean; riasec: { top: string[] } | null };
  tests: { top: string[]; le: string }[];
  liens: { id: string; sens: "enfant" | "parent"; relation: string; statut: string; consentement: string | null; personne: { id: string; prenom: string; nom: string; role: string } | null; invite: string | null }[];
  candidatures: { id: string; numero: string; statut: string; campus: string | null; soumise: string | null; decidee: string | null; creee: string; pieces: string[]; demandees: string[]; etablissementId: string; etablissement: string; sigle: string; ville: string; programme: string }[];
  pieces: { id: string; type: string; label: string | null; fichier: string; taille: number; statut: string; motif: string | null; le: string }[];
  accompagnement: { id: string; formule: string; montant: number; statut: string; reference: string | null; activeLe: string | null; expireLe: string | null; le: string }[];
  listeVoeux?: { annee: string; clotureeLe: string | null };
  rendezVous: { id: string; sujet: string; statut: string; prevu: string | null; souhaite: string | null; le: string }[];
  navi: { questions: number; dernieres: { id: string; at: string; question: string }[]; suivi: { notes: string; le: string } | null };
  favoris: { kind: string; itemId: string }[];
};
const DOC = Object.fromEntries(DOC_TYPES);
const date = (s: string | null | undefined) => (s ? new Date(s).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" }) : "—");
const RIASEC = Object.fromEntries(riasec.map((r) => [r.code, r.nom]));
const FIN: Record<string, string> = { garant: "Garant", bourse: "Bourse", pret: "Prêt", autofinance: "Autofinancement" };
const ko = (n: number) => (n > 1e6 ? `${(n / 1e6).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} Mo` : `${Math.max(1, Math.round(n / 1e3))} Ko`);

function Ligne({ k, v }: { k: string; v: React.ReactNode }) {
  if (v == null || v === false || v === "" || (Array.isArray(v) && !v.length)) return null;
  return <div className="flex min-w-0 flex-col gap-0.5 sm:flex-row sm:gap-3"><dt className="shrink-0 text-xs font-bold text-ink-mute sm:w-40 sm:text-[13px]">{k}</dt><dd className="min-w-0 text-sm font-semibold [overflow-wrap:anywhere]">{v}</dd></div>;
}

// Retour d'une pièce non conforme à son propriétaire, avec un commentaire (notification, e-mail, SMS).
function RetourPiece({ id, statut, onDone }: { id: string; statut: string; onDone: () => void }) {
  const [ouvert, setOuvert] = useState(false);
  const [motif, setMotif] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const go = async (chemin: "retour" | "valide") => {
    setEnvoi(true); setErr(null);
    try { await api(`/admin/documents/${id}/${chemin}`, { body: chemin === "retour" ? { motif } : {} }); setOuvert(false); setMotif(""); onDone(); }
    catch (e) { setErr(e instanceof Error ? e.message : "Échec."); }
    finally { setEnvoi(false); }
  };
  if (!ouvert) return (
    <span className="flex flex-wrap gap-2">
      {statut !== "refuse" && <button type="button" onClick={() => setOuvert(true)} className="text-xs font-bold text-[#b8213f] underline">Retourner (non conforme)</button>}
      {statut !== "valide" && <button type="button" disabled={envoi} onClick={() => go("valide")} className="text-xs font-bold text-[#0b7a3d] underline">Déclarer conforme</button>}
      {err && <span className="w-full text-xs font-semibold text-[#b8213f]">{err}</span>}
    </span>
  );
  return (
    <form className="flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); go("retour"); }}>
      <textarea className="input min-h-[70px] text-sm" aria-label="Commentaire pour l'élève" value={motif} onChange={(e) => setMotif(e.target.value)} maxLength={1000} placeholder="Ce qui ne va pas : photo floue, page manquante, document périmé…" />
      {err && <span className="text-xs font-semibold text-[#b8213f]">{err}</span>}
      <span className="flex gap-2"><button type="submit" disabled={envoi || motif.trim().length < 5} className="btn bg-[#d42a50] px-3 py-1.5 text-xs text-white disabled:opacity-50">Retourner à l&apos;élève</button><button type="button" onClick={() => setOuvert(false)} className="btn-ghost px-3 py-1.5 text-xs">Annuler</button></span>
    </form>
  );
}

const FORMULES: [string, string][] = [["traitement", "Frais de dossier (année scolaire)"], ["normal", "Pack Normal"], ["medium", "Pack Médium"], ["premium", "Pack Premium"]];
// Frais de dossier et packs d'un élève ; activation manuelle (règlement reçu au cabinet, pack convenu en rendez-vous :
// le montant convenu est obligatoire pour un pack, 0 s'il est offert).
function PacksEleve({ id, lignes, liste, onDone }: { id: string; lignes: Dossier["accompagnement"]; liste?: Dossier["listeVoeux"]; onDone: () => void }) {
  const [formule, setFormule] = useState("traitement");
  const [motif, setMotif] = useState("");
  const [montant, setMontant] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const activer = async (e: React.FormEvent) => {
    e.preventDefault(); setEnvoi(true); setErr(null);
    try { await api("/admin/accompagnement/activer", { body: { eleve: id, formule, motif, montant: montant === "" ? undefined : Number(montant) } }); setMotif(""); setMontant(""); onDone(); }
    catch (x) { setErr(x instanceof Error ? x.message : "Échec."); }
    finally { setEnvoi(false); }
  };
  const nom = Object.fromEntries(FORMULES);
  return (
    <Panel title="Frais de dossier et packs" icon={Gem} className="mt-5">
      {lignes.length ? (
        <ul className="flex flex-col gap-1.5 text-sm">
          {lignes.map((l) => <li key={l.id} className="flex flex-wrap items-center gap-2"><b>{nom[l.formule] ?? l.formule}</b><StatusBadge status={l.statut} /><span className="text-xs text-ink-mute">{l.montant.toLocaleString("fr-FR")} F CFA · commandé le {date(l.le)}{l.expireLe ? ` · valable jusqu'au ${date(l.expireLe)}` : ""}{l.reference ? ` · ${l.reference}` : ""}</span></li>)}
        </ul>
      ) : <p className="text-sm text-ink-mute">Aucune formule souscrite.</p>}
      <form onSubmit={activer} className="grid gap-2 rounded-2xl bg-[#f6f8fc] p-3 sm:grid-cols-[1fr_1fr_140px_auto] sm:items-end">
        <label className="flex flex-col gap-1 text-xs font-bold">Formule<select className="input" value={formule} onChange={(e) => setFormule(e.target.value)}>{FORMULES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
        <label className="flex flex-col gap-1 text-xs font-bold">Motif (référence du règlement…)<input className="input" value={motif} onChange={(e) => setMotif(e.target.value)} maxLength={300} /></label>
        <label className="flex flex-col gap-1 text-xs font-bold">{formule === "traitement" ? "Montant reçu (F CFA)" : "Montant convenu (F CFA)"}<input className="input" inputMode="numeric" value={montant} onChange={(e) => setMontant(e.target.value.replace(/\D/g, ""))} placeholder={formule === "traitement" ? "montant des frais" : "montant convenu"} required={formule !== "traitement"} /></label>
        <button type="submit" disabled={envoi || motif.trim().length < 3} className="btn-primary py-2.5 text-[13px] disabled:opacity-50">Activer</button>
        {err && <span className="text-xs font-semibold text-[#b8213f] sm:col-span-4">{err}</span>}
      </form>
      {liste?.clotureeLe && <RouvrirListe id={id} liste={liste} onDone={onDone} />}
    </Panel>
  );
}

// Liste de vœux clôturée à la soumission du dossier : l'équipe peut la rouvrir (refus partout, changement de projet).
function RouvrirListe({ id, liste, onDone }: { id: string; liste: NonNullable<Dossier["listeVoeux"]>; onDone: () => void }) {
  const [motif, setMotif] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const rouvrir = async (e: React.FormEvent) => {
    e.preventDefault(); setEnvoi(true); setErr(null);
    try { await api(`/admin/eleves/${id}/rouvrir-liste`, { body: { motif } }); setMotif(""); onDone(); }
    catch (x) { setErr(x instanceof Error ? x.message : "Échec."); }
    finally { setEnvoi(false); }
  };
  return (
    <form onSubmit={rouvrir} className="grid gap-2 rounded-2xl border border-dashed border-slate-300 p-3 sm:grid-cols-[1fr_auto] sm:items-end">
      <span className="text-sm sm:col-span-2"><b>Liste de vœux {liste.annee} clôturée</b> le {date(liste.clotureeLe!)} : l&apos;élève ne peut plus ajouter de formation.</span>
      <label className="flex flex-col gap-1 text-xs font-bold">Motif de la réouverture<input className="input" value={motif} onChange={(e) => setMotif(e.target.value)} maxLength={300} placeholder="Refus de toutes les écoles, nouveau projet…" /></label>
      <button type="submit" disabled={envoi || motif.trim().length < 3} className="btn-ghost py-2.5 text-[13px] disabled:opacity-50">Rouvrir la liste</button>
      {err && <span className="text-xs font-semibold text-[#b8213f] sm:col-span-2">{err}</span>}
    </form>
  );
}

// Échange direct sur la messagerie de la plateforme (fil « Équipe Navigoal » de ce compte).
function EcrireDirect({ id }: { id: string }) {
  const [envoi, setEnvoi] = useState(false);
  const ouvrir = async () => {
    setEnvoi(true);
    try { const c = await api<{ id: string }>(`/admin/utilisateurs/${id}/echange`, { body: {} }); window.location.href = `/admin/messagerie/?fil=${c.id}`; }
    catch (e) { alert((e as Error).message); setEnvoi(false); }
  };
  return <button type="button" onClick={ouvrir} disabled={envoi} className="btn-primary min-h-[44px] justify-center px-3 text-[13px]"><Send size={16} />{envoi ? "Ouverture…" : "Écrire sur Navigoal"}</button>;
}

export function AdminDossier({ id }: { id: string }) {
  const d = useApi<Dossier>(`/admin/utilisateurs/${id}`);
  if (d.error) return <LoadError error={d.error} reload={d.reload} />;
  if (!d.data) return <Loading />;
  const { compte: c, profil: p, candidatures, pieces } = d.data;
  const tel = c.telephone?.replace(/[^\d+]/g, "");
  const age = c.anneeNaissance ? new Date().getFullYear() - c.anneeNaissance : null;
  const parPiece = new Map(pieces.map((x) => [x.id, x]));

  return (
    <div className="min-w-0 max-w-full">
      <Link href="/admin/utilisateurs" className="mb-3 inline-flex items-center gap-1.5 text-[13px] font-bold text-brand-600"><ArrowLeft size={15} />Utilisateurs</Link>
      <AdminHeader eyebrow={`Dossier · ${ROLE_LABEL[c.role] ?? c.role}`} title={<span className="flex items-center gap-3"><Avatar name={`${c.prenom} ${c.nom}`} size={48} photo={`/api/utilisateurs/${c.id}/photo/`} />{c.prenom} {c.nom}</span>}
        sub={<span className="flex flex-wrap items-center gap-x-2 gap-y-1"><Chip tone={ROLE_TONE[c.role]}>{ROLE_LABEL[c.role] ?? c.role}</Chip><StatusBadge status={c.statut} />{c.pays && <Flag code={c.pays} withName />}{c.ville && <span>· {c.ville}</span>}{age && <span>· {age} ans</span>}</span>} />

      {d.data.incomplet.length > 0 && (
        <div className="mb-4 rounded-2xl border border-[#ffd0d9] bg-[#fff5f7] p-3 text-[13px] text-[#a3173a]">
          <b>Une partie du dossier n&apos;a pas pu être chargée.</b> Le reste est à jour. Détail (à transmettre pour correction) :
          <ul className="mt-1 list-disc pl-5">{d.data.incomplet.map((x) => <li key={x.partie}><b>{x.partie}</b> : {x.erreur}</li>)}</ul>
        </div>
      )}
      <div className="mb-5 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        {c.email && <a href={`mailto:${c.email}`} className="btn-ghost min-h-[44px] justify-center px-3 text-[13px]"><Mail size={16} />E-mail</a>}
        {tel && <a href={`tel:${tel}`} className="btn-ghost min-h-[44px] justify-center px-3 text-[13px]"><Phone size={16} />Appeler</a>}
        {tel && <a href={`https://wa.me/${tel.replace(/^\+/, "")}`} target="_blank" rel="noopener noreferrer" className="btn-ghost min-h-[44px] justify-center px-3 text-[13px]"><MessageCircle size={16} />WhatsApp</a>}
        {c.role !== "admin" && <EcrireDirect id={c.id} />}
      </div>

      <div className="grid items-start gap-5 [&>*]:min-w-0 xl:grid-cols-2">
        <Panel title="Identité et compte" icon={UserIcon}>
          <dl className="flex flex-col gap-2.5">
            <Ligne k="E-mail" v={c.email && <>{c.email} {c.emailVerifie ? <span className="text-xs text-[#0b7a3d]">✓ vérifié</span> : <span className="text-xs text-ink-mute">non vérifié</span>}</>} />
            <Ligne k="Téléphone" v={c.telephone && <>{c.telephone} {c.telephoneVerifie ? <span className="text-xs text-[#0b7a3d]">✓ vérifié</span> : <span className="text-xs text-ink-mute">non vérifié</span>}</>} />
            <Ligne k="Année de naissance" v={c.anneeNaissance && `${c.anneeNaissance}${age != null && age < 18 ? " (mineur)" : ""}`} />
            <Ligne k="Inscrit le" v={date(c.inscritLe)} />
            <Ligne k="Dernière connexion" v={c.derniereConnexion ? new Date(c.derniereConnexion).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" }) : "Jamais"} />
            <Ligne k="Arrivé par" v={c.acquisition && [c.acquisition.utm_source, c.acquisition.utm_content, c.acquisition.ref && `parrainage ${c.acquisition.ref}`].filter(Boolean).join(" · ")} />
          </dl>
        </Panel>

        {p && (
          <Panel title="Profil et projet" icon={Target}>
            <dl className="flex flex-col gap-2.5">
              <Ligne k="Niveau" v={[p.niveau, p.serie && (serieById[p.serie]?.intitule ?? p.serie)].filter(Boolean).join(" · ")} />
              <Ligne k="Établissement actuel" v={p.etablissementActuel} />
              <Ligne k="Résultats" v={p.moyenne != null && <>{p.moyenne.toLocaleString("fr-FR")}/20{p.mention ? ` · ${p.mention}` : ""}{p.anneeBac ? ` · bac ${p.anneeBac}` : ""} {p.moyenneVerifiee && <span className="text-xs text-[#0b7a3d]">✓ vérifiée</span>}</>} />
              <Ligne k="Métiers visés" v={p.metiersVises.map((m) => metierById[m]?.nom ?? m).join(" · ")} />
              <Ligne k="Projet" v={p.projet} />
              <Ligne k="Rentrée souhaitée" v={p.rentree} />
              <Ligne k="Villes souhaitées" v={p.preferences.villes?.join(", ")} />
              <Ligne k="Après ses études" v={libelleApresEtudes(p.preferences.apresEtudes) ?? undefined} />
              <Ligne k="Budget annuel" v={p.preferences.budgetAnnuel && `${p.preferences.budgetAnnuel.toLocaleString("fr-FR")} ${p.preferences.devise ?? "MAD"}`} />
              <Ligne k="Budget logement / mois" v={p.preferences.logement?.budget && `${p.preferences.logement.budget.toLocaleString("fr-FR")} ${p.preferences.logement.devise === "XAF" || p.preferences.logement.devise === "XOF" ? "F CFA" : p.preferences.logement.devise ?? "(devise non précisée)"}`} />
              <Ligne k="Financement" v={Object.entries(p.financement ?? {}).filter(([, v]) => v).map(([k]) => FIN[k] ?? k).join(" · ")} />
              <Ligne k="Visible des écoles" v={p.visibleEcoles ? "Oui (vivier Premium)" : "Non"} />
            </dl>
          </Panel>
        )}

        <Panel title="Test d'orientation" icon={GraduationCap}>
          {d.data.tests.length ? (
            <ul className="flex flex-col gap-2 text-sm">
              {d.data.tests.map((t, i) => <li key={i} className="flex flex-wrap items-center gap-1.5"><span className="text-xs text-ink-mute">{date(t.le)}</span>{t.top.map((x) => <Chip key={x} tone="violet">{RIASEC[x] ?? x}</Chip>)}</li>)}
            </ul>
          ) : <p className="text-sm text-ink-mute">Test pas encore passé.</p>}
        </Panel>

        {d.data.liens.length > 0 && (
          <Panel title={c.role === "parent" ? "Enfants suivis" : "Parents et garants"} icon={Users}>
            <ul className="flex flex-col gap-2 text-sm">
              {d.data.liens.map((l) => (
                <li key={l.id} className="flex flex-wrap items-center gap-2">
                  {l.personne ? <Link href={`/admin/utilisateurs/${l.personne.id}`} className="font-bold text-brand-700">{l.personne.prenom} {l.personne.nom}</Link> : <span className="font-bold">{l.invite ?? "Invitation"}</span>}
                  <span className="text-xs text-ink-mute">{l.relation} · {l.statut === "actif" ? "lien actif" : l.statut === "invite" ? "invitation envoyée" : "refusé"}{l.consentement ? ` · consentement le ${date(l.consentement)}` : ""}</span>
                </li>
              ))}
            </ul>
          </Panel>
        )}
      </div>

      <Panel title={`Candidatures (${candidatures.length})`} icon={FileText} className="mt-5">
        {candidatures.length ? (
          <ul className="divide-y divide-slate-100">
            {candidatures.map((a) => (
              <li key={a.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:gap-4">
                <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                  <b className="block text-sm">{a.programme}</b>
                  <span className="block text-xs text-ink-mute">{a.sigle || a.etablissement} · {a.campus ?? a.ville} · n° {a.numero} · {a.soumise ? `envoyée le ${date(a.soumise)}` : `créée le ${date(a.creee)}`}{a.decidee ? ` · décision le ${date(a.decidee)}` : ""}</span>
                  {a.pieces.length > 0 && <span className="mt-1 block text-xs text-ink-soft">{a.pieces.length} pièce{a.pieces.length > 1 ? "s" : ""} jointe{a.pieces.length > 1 ? "s" : ""}{a.demandees.length ? ` · demandée${a.demandees.length > 1 ? "s" : ""} : ${a.demandees.map((t) => DOC[t] ?? t).join(", ")}` : ""}</span>}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={a.statut} />
                  {a.pieces.some((x) => parPiece.has(x)) && <a href={apiUrl(`/ecole/candidatures/${a.id}/dossier.zip`)} className="btn-ghost min-h-[40px] px-3 text-[13px]"><Download size={15} />Dossier ZIP</a>}
                </div>
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-ink-mute">Aucune candidature.</p>}
      </Panel>

      <Panel title={`Pièces déposées (${pieces.length})`} icon={Download} className="mt-5">
        {pieces.length ? (
          <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {pieces.map((x) => (
              <li key={x.id} className="min-w-0">
                <div className={`flex flex-col gap-2 rounded-2xl border p-3 ${x.statut === "refuse" ? "border-[#ffc2cf] bg-[#fff6f8]" : "border-slate-200"}`}>
                  <a href={apiUrl(`/documents/${x.id}/fichier`)} target="_blank" rel="noopener" className="flex items-center gap-3 hover:text-brand-700">
                    <FileText size={20} className="shrink-0 text-brand-600" />
                    <span className="min-w-0 flex-1"><b className="block truncate text-sm">{x.label || DOC[x.type] || x.type}</b><span className="block truncate text-xs text-ink-mute">{x.fichier}</span><span className="block text-xs text-ink-mute">{ko(x.taille)} · {date(x.le)}{x.statut === "valide" ? " · conforme" : x.statut === "refuse" ? " · retournée" : ""}</span></span>
                  </a>
                  {x.motif && <span className="text-xs font-semibold text-[#b8213f]">Motif : {x.motif}</span>}
                  <RetourPiece id={x.id} statut={x.statut} onDone={d.reload} />
                </div>
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-ink-mute">Aucune pièce déposée.</p>}
      </Panel>

      {["eleve", "etudiant"].includes(d.data.compte.role) && <PacksEleve id={d.data.compte.id} lignes={d.data.accompagnement ?? []} liste={d.data.listeVoeux} onDone={d.reload} />}

      <div className="mt-5 grid items-start gap-5 [&>*]:min-w-0 xl:grid-cols-3">
        <Panel title="Rendez-vous conseiller" icon={CalendarClock}>
          {d.data.rendezVous.length ? d.data.rendezVous.map((r) => <p key={r.id} className="text-sm"><b>{r.sujet}</b> <span className="text-xs text-ink-mute">· {r.statut} · {date(r.prevu ?? r.souhaite ?? r.le)}</span></p>) : <p className="text-sm text-ink-mute">Aucun rendez-vous.</p>}
        </Panel>
        <Panel title={`Navi (${d.data.navi.questions} question${d.data.navi.questions > 1 ? "s" : ""})`} icon={Bot}>
          {d.data.navi.dernieres.length ? d.data.navi.dernieres.map((q) => <p key={q.id} className="line-clamp-2 break-words text-sm [overflow-wrap:anywhere]"><span className="text-xs text-ink-mute">{date(q.at)} · </span>{q.question}</p>) : <p className="text-sm text-ink-mute">Aucune question à Navi (90 derniers jours).</p>}
          {d.data.navi.suivi?.notes && <div className="rounded-xl bg-[#f6f8fe] p-3"><p className="text-xs font-bold text-ink-mute">Fiche de suivi de Navi · {date(d.data.navi.suivi.le)}</p><p className="mt-1 whitespace-pre-wrap text-[13px] text-ink-soft">{d.data.navi.suivi.notes}</p></div>}
          {d.data.navi.questions > 0 && <Link href="/admin/navi" className="text-[13px] font-bold text-brand-600">Voir dans le suivi de Navi →</Link>}
        </Panel>
        <Panel title={`Favoris (${d.data.favoris.length})`} icon={Heart}>
          {d.data.favoris.length ? <p className="text-sm">{(["metier", "formation", "etablissement", "program", "logement"] as const).map((k) => [k, d.data!.favoris.filter((f) => f.kind === k).length] as const).filter(([, n]) => n).map(([k, n]) => `${n} ${({ metier: "métier", formation: "formation", etablissement: "école", program: "programme", logement: "logement" })[k]}${n > 1 ? "s" : ""}`).join(" · ")}</p> : <p className="text-sm text-ink-mute">Aucun favori.</p>}
        </Panel>
      </div>
      <p className="mt-4 text-xs text-ink-mute">Consultation enregistrée dans le journal d&apos;audit. Données personnelles : à n&apos;utiliser que pour accompagner cet utilisateur.</p>
    </div>
  );
}
