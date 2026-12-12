"use client";
// Dossier unique (décembre 2026) : l'élève renseigne une seule fois les pièces exigées par toutes les écoles de sa liste
// de vœux (sans rien cocher), la lettre de motivation commune, puis revient à sa liste pour la soumettre.
// Les pièces retournées par l'équipe Navigoal sont signalées avec leur motif et se remplacent ici ; les pièces demandées
// par une école après la transmission se déposent dans un bloc à part et repartent vers cette école seulement.
import Link from "@/components/ui/Link";
import { AlertCircle, ArrowLeft, Check, Download, FileText, FileUp, ListChecks, School, Send, Upload } from "lucide-react";
import { useEffect, useState } from "react";
import { Alert, Button, Empty, Loading, PageHeader, Panel, useToast } from "@/components/app/kit";
import { FileDrop, FormError, Textarea } from "@/components/app/form";
import { api } from "@/lib/api";
import { useAction, useApi } from "@/hooks/useApi";
import { RelectureNavi } from "./RelectureNavi";

type DocMini = { id: string; fileName: string; createdAt: string; status?: string; motifRetour?: string | null };
type Piece = { code: string; libelle: string; type: string; scope: string | null; obligatoire: boolean; ecole: boolean; ecoles: string[]; doc: DocMini | null; retour: DocMini | null };
type Fiche = { etablissement: string; sigle: string; fiche: { nom: string; url: string; maj: string } };
type Voeu = { id: string; number: string; status: string; programme: string; etablissement: { id: string; nom: string; sigle: string }; campus: string | null; campuses: string[] };
type Demande = { id: string; number: string; programme: string; etablissement: { id: string; nom: string; sigle: string }; pieces: { code: string; libelle: string; type: string; scope: string | null; doc: DocMini | null }[] };
export type DossierEleve = { voeux: Voeu[]; pieces: Piece[]; manquantes: number; fiches: Fiche[]; motivation: string; modifiable: boolean; aCorriger: boolean; demandesEcoles: Demande[] };

export function MonDossier() {
  const toast = useToast();
  const d = useApi<DossierEleve>("/moi/dossier");
  const [motivation, setMotivation] = useState("");
  const [ouvert, setOuvert] = useState<string | null>(null);
  const save = useAction();
  const renvoi = useAction();
  useEffect(() => { if (d.data) setMotivation(d.data.motivation); }, [d.data]);

  if (d.error) return <><PageHeader title="Mon dossier" /><Alert tone="error" title="Dossier indisponible">{d.error.message}</Alert></>;
  if (!d.data) return <><PageHeader title="Mon dossier" /><Loading label="Chargement de ton dossier…" /></>;
  const x = d.data;
  const oblig = x.pieces.filter((p) => p.obligatoire);
  const faites = oblig.filter((p) => p.doc).length;
  const mots = motivation.trim() ? motivation.trim().split(/\s+/).length : 0;
  const enregistrer = () => save.run(async () => { await api("/moi/dossier", { method: "PUT", body: { motivation } }); toast("Lettre de motivation enregistrée"); return true; });
  const envoyerEcole = (id: string) => renvoi.run(async () => { await api(`/candidatures/${id}/envoyer`, { body: {} }); toast("Pièces envoyées à l'école"); await d.reload(); });

  if (!x.voeux.length && !x.demandesEcoles.length) return (
    <>
      <PageHeader title="Mon dossier" crumbs={[["Ma liste de vœux", "/espace/candidatures"], ["Mon dossier"]]} />
      <Empty icon={ListChecks} title="Commence par ta liste de vœux" text="Ajoute les formations qui t'intéressent : ton dossier réunira les pièces demandées par toutes les écoles de ta liste." action={<Link href="/formations" className="btn-primary">Rechercher une formation</Link>} />
    </>
  );

  return (
    <>
      <PageHeader title="Mon dossier de candidature" crumbs={[["Ma liste de vœux", "/espace/candidatures"], ["Mon dossier"]]}
        sub={`Un seul dossier pour tes ${x.voeux.length} vœu${x.voeux.length > 1 ? "x" : ""} : chaque pièce est déposée une fois et envoyée à toutes les écoles qui la demandent.`}
        actions={<Link href="/espace/candidatures" className="btn-ghost min-h-[44px]"><ArrowLeft size={16} />Revenir à ma liste</Link>} />

      {x.aCorriger && <div className="mb-4"><Alert tone="warn" title="L'équipe Navigoal te demande de corriger ton dossier">Remplace les pièces signalées en rouge, puis reviens à ta liste et clique sur « Renvoyer mon dossier ». Pas de nouveaux frais.</Alert></div>}

      {x.demandesEcoles.map((v) => {
        const pret = v.pieces.every((p) => p.doc);
        return (
          <section key={v.id} className="card mb-4 flex flex-col gap-3 rounded-[22px] border-2 border-[#f3b8c4] p-4 sm:p-5">
            <div className="flex items-start gap-3"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#ffecef] text-[#b8213f]"><School size={19} /></span>
              <span className="min-w-0 flex-1"><b className="block">{v.etablissement.nom} te demande {v.pieces.length > 1 ? "des pièces complémentaires" : "une pièce complémentaire"}</b><span className="text-[13px] text-ink-mute">{v.programme} · n° {v.number}</span></span></div>
            <ul className="flex flex-col gap-2">
              {v.pieces.map((p) => (
                <li key={p.code} className="rounded-2xl border border-[#eef1f8] p-3">
                  <div className="flex items-center gap-3"><Etat ok={!!p.doc} /><span className="min-w-0 flex-1 text-sm font-semibold">{p.libelle}{p.doc && <span className="block truncate text-xs font-normal text-ink-mute">{p.doc.fileName}</span>}</span>
                    <button type="button" onClick={() => setOuvert(ouvert === `${v.id}:${p.code}` ? null : `${v.id}:${p.code}`)} className="btn-ghost min-h-[36px] shrink-0 px-3 py-1.5 text-[13px]"><Upload size={14} />{p.doc ? "Changer" : "Déposer"}</button></div>
                  {ouvert === `${v.id}:${p.code}` && <div className="mt-3"><FileDrop type={p.type} scope={p.scope} compact onUploaded={() => { setOuvert(null); toast("Pièce déposée"); d.reload(); }} /></div>}
                </li>
              ))}
            </ul>
            <FormError error={renvoi.error} />
            <Button icon={Send} disabled={!pret} loading={renvoi.pending} onClick={() => envoyerEcole(v.id)} className="self-start">Envoyer à {v.etablissement.sigle}</Button>
          </section>
        );
      })}

      {x.voeux.length > 0 && (
        <div className="grid items-start gap-4 lg:grid-cols-[1fr_300px]">
          <div className="flex flex-col gap-4">
            <Panel title="Pièces de mon dossier" icon={FileText} action={<span className={`chip ${faites === oblig.length ? "bg-[#e8f8ef] text-[#0b7a3d]" : "bg-brand-50 text-brand-700"}`}>{faites} / {oblig.length}</span>}>
              {!x.modifiable && <p className="rounded-xl bg-[#f6f8fe] px-3.5 py-2.5 text-[13px] text-ink-soft">Ton dossier est soumis : il est en attente des frais de dossier ou en vérification par un conseiller Navigoal. Tu pourras le modifier s&apos;il te le demande.</p>}
              <ul className="flex flex-col gap-2">
                {x.pieces.map((p) => (
                  <li key={p.code} className={`rounded-2xl border p-3 ${p.retour ? "border-[#f3b8c4] bg-[#fff8f9]" : "border-[#eef1f8]"}`}>
                    <div className="flex items-center gap-3">
                      <Etat ok={!!p.doc} retour={!!p.retour} />
                      <span className="min-w-0 flex-1 text-sm font-semibold">{p.libelle}{!p.obligatoire && <span className="ml-1.5 text-xs font-normal text-ink-mute">(facultatif)</span>}
                        {p.ecole && <span className="chip ml-1.5 bg-sun-100 px-2 py-0.5 text-[11px] text-[#a55a00]">demandée par {p.ecoles.join(", ")}</span>}
                        {p.doc && <span className="block truncate text-xs font-normal text-ink-mute">{p.doc.fileName} · déposé le {new Date(p.doc.createdAt).toLocaleDateString("fr-FR")}</span>}
                        {p.retour && <span className="mt-0.5 block text-xs font-semibold text-[#b8213f]">Retournée{p.retour.motifRetour ? ` : ${p.retour.motifRetour}` : ""}. Dépose une nouvelle pièce.</span>}
                      </span>
                      {x.modifiable && <button type="button" onClick={() => setOuvert(ouvert === p.code ? null : p.code)} className="btn-ghost min-h-[36px] shrink-0 px-3 py-1.5 text-[13px]"><Upload size={14} />{p.doc || p.retour ? "Remplacer" : p.type === "fiche_candidature" ? "Téléverser remplie" : "Déposer"}</button>}
                    </div>
                    {ouvert === p.code && <div className="mt-3 border-t border-[#eef1f8] pt-3"><FileDrop type={p.type} scope={p.scope} libelle={p.ecole ? p.libelle : undefined} pages={p.type === "fiche_candidature" || p.ecole} compact onUploaded={() => { setOuvert(null); toast(p.doc || p.retour ? "Pièce remplacée" : "Pièce déposée"); d.reload(); }} /></div>}
                  </li>
                ))}
              </ul>
            </Panel>
            <Panel title="Lettre de motivation" icon={FileText} action={<span className="text-xs text-ink-mute">{mots} mots</span>}>
              <Textarea id="motiv" aria-label="Lettre de motivation" value={motivation} onChange={(e) => setMotivation(e.target.value)} rows={8} disabled={!x.modifiable} placeholder="Parle de ton parcours, de ce qui te motive et de ton projet professionnel. Elle sera jointe à chacun de tes vœux." />
              <span className="text-xs text-ink-mute">Facultative mais conseillée : 250 à 500 mots. Une seule lettre pour toutes les écoles de ta liste.</span>
              <FormError error={save.error} />
              {x.modifiable && <Button variant="ghost" onClick={enregistrer} loading={save.pending} className="self-start">Enregistrer la lettre</Button>}
              {x.modifiable && <RelectureNavi texte={motivation} />}
            </Panel>
          </div>
          <aside className="flex flex-col gap-4">
            {x.fiches.length > 0 && (
              <section className="card flex flex-col gap-3 rounded-[22px] p-4 sm:p-5">
                <b>Fiches de candidature à remplir</b>
                <span className="text-[13px] text-ink-mute">Télécharge, remplis, date et signe, puis dépose-la dans la ligne « Fiche de candidature » correspondante.</span>
                {x.fiches.map((f) => <a key={f.etablissement} href={f.fiche.url} target="_blank" rel="noopener" className="btn-ghost justify-start px-3 py-2 text-[13px]"><Download size={15} />Fiche {f.sigle}</a>)}
              </section>
            )}
            <section className="card flex flex-col gap-2.5 rounded-[22px] p-4 text-sm sm:p-5">
              <b>Format accepté</b>
              <span className="text-ink-soft">PDF, JPG, PNG ou WebP · 8 Mo maximum · documents lisibles et complets.</span>
              <span className="text-xs text-ink-mute">Une photo floue ou recadrée sera retournée par le conseiller. Pièces en langue étrangère : joins une traduction en français si l&apos;école la demande.</span>
            </section>
            <section className="card flex flex-col gap-3 rounded-[22px] bg-brand-50 p-4 sm:p-5">
              <b>Ensuite</b>
              <span className="text-[13px] text-ink-soft">{x.manquantes ? `Il manque ${x.manquantes} pièce${x.manquantes > 1 ? "s" : ""} obligatoire${x.manquantes > 1 ? "s" : ""}.` : "Toutes les pièces obligatoires sont déposées."} Reviens à ta liste de vœux pour {x.aCorriger ? "renvoyer ton dossier" : "la clôturer et soumettre ton dossier"}.</span>
              <Link href="/espace/candidatures" className="btn-primary justify-center"><ListChecks size={16} />Ma liste de vœux</Link>
            </section>
          </aside>
        </div>
      )}
    </>
  );
}

function Etat({ ok, retour }: { ok: boolean; retour?: boolean }) {
  return retour ? <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#ffecef] text-[#b8213f]" aria-label="Pièce retournée"><AlertCircle size={15} /></span>
    : ok ? <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#e8f8ef] text-[#0b7a3d]" aria-label="Pièce déposée"><Check size={14} strokeWidth={3} /></span>
    : <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#fff4e0] text-[#a55a00]" aria-label="Pièce à déposer"><FileUp size={14} /></span>;
}
